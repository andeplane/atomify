import { GROUP_LABEL_PREFIX } from "../utils/lammpsGroups";
import {
  modifierAxisLabels,
  parseUnitStyle,
  type UnitStyle,
} from "../utils/units";
import { v4 as uuidv4 } from "uuid";
import type {
  LAMMPSWeb as NativeLammps,
  LammpsModule,
  ModifierCategory,
  ModifierSnapshot,
  ModifierInfo,
} from "lammps.js";
import { heapView } from "./heap";
import { ModifierType } from "../types";
import type { EngineModifier, EnginePerAtom } from "./engineFrame";

const COMPUTE_TYPES: Record<string, ModifierType> = {
  pressure: ModifierType.ComputePressure,
  temp: ModifierType.ComputeTemp,
  pe: ModifierType.ComputePE,
  ke: ModifierType.ComputeKE,
  rdf: ModifierType.ComputeRDF,
  msd: ModifierType.ComputeMSD,
  vacf: ModifierType.ComputeVACF,
  com: ModifierType.ComputeCOM,
  gyration: ModifierType.ComputeGyration,
  "ke/atom": ModifierType.ComputeKEAtom,
  "property/atom": ModifierType.ComputePropertyAtom,
  "cluster/atom": ModifierType.ComputeClusterAtom,
  "cna/atom": ModifierType.ComputeCNAAtom,
};

const FIX_TYPES: Record<string, ModifierType> = {
  "ave/chunk": ModifierType.FixAveChunk,
  "ave/histo": ModifierType.FixAveHisto,
  "ave/time": ModifierType.FixAveTime,
};

function modifierType(category: ModifierCategory, style: string): ModifierType {
  if (category === "compute") {
    return COMPUTE_TYPES[style] ?? ModifierType.ComputeOther;
  }
  if (category === "fix") {
    return FIX_TYPES[style] ?? ModifierType.FixOther;
  }
  return ModifierType.VariableOther;
}

/** Manages the private LAMMPS variables and copies modifier data for each frame. */
export class ModifierReader {
  constructor(
    private readonly module: LammpsModule,
    private readonly native: NativeLammps,
  ) {}

  reset() {
    this.groups.clear();
    this.unitStyle = undefined;
  }

  installRadiusVariables() {
    // Definitions survive LAMMPS clear and evaluate against the current atom
    // style. Define them before execution: commands are forbidden mid-run.
    this.native.runCommand(
      `variable ${this.radiusFlagName} equal extract_setting(radius_flag)`,
    );
    this.native.runCommand(`variable ${this.radiusName} atom radius`);
  }

  private unitStyle?: UnitStyle;
  observeOutput(line: string) {
    const units = parseUnitStyle(line);
    if (units) this.unitStyle = units;
  }
  getUnitStyle() {
    return this.unitStyle;
  }
  // Private atom variables expose optional native properties without parsing
  // atom_style commands (hybrid styles and read_restart work too).
  private readonly radiusFlagName = `atomify_radius_flag_${uuidv4().replaceAll("-", "")}`;
  private readonly radiusName = `${this.radiusFlagName}_values`;

  private readonly groupPrefix = `atomify_groups_${uuidv4().replaceAll("-", "")}_`;
  private groups = new Map<string, { flag: string; values: string }>();

  /** Build variable commands in JS; the input interpreter executes them. */
  prepareGroupVariables(names: string[]): string {
    this.groups.clear();
    return names
      .map((name, i) => {
        const flag = `${this.groupPrefix}${i}_exists`;
        const values = `${this.groupPrefix}${i}_mask`;
        this.groups.set(`${GROUP_LABEL_PREFIX}${name}`, { flag, values });
        return `variable ${flag} equal is_defined(group,${name})\nvariable ${values} atom gmask(${name})\n`;
      })
      .join("");
  }

  /**
   * Invoke and sync one modifier, treating a LAMMPS error as "no data yet".
   *
   * The final snapshot the worker takes after every script (so `run 0`
   * structure views get a frame) can reach computes LAMMPS never
   * initialized: a script without any run/minimize never calls init(), so
   * e.g. `compute rdf` has no neighbor list and invoking it throws "Trying
   * to build an occasional neighbor list before initialization is
   * complete". LAMMPS errors are recoverable exceptions in library mode, so
   * skip that modifier (the caller falls back to its static info) instead of
   * failing the whole snapshot — and with it the run.
   */
  private trySyncModifier(
    category: ModifierCategory,
    name: string,
  ): ModifierSnapshot | null {
    try {
      return this.native.syncModifier(category, name);
    } catch {
      return null;
    }
  }

  /**
   * Snapshot every tracked compute/fix/variable — invoking each and copying
   * its scalar and 1D series out of the wasm heap — plus, when a per-atom
   * coloring target is set, that compute's per-atom float64 values. Used by
   * the worker to fill each streamed EngineFrame; every array is a fresh copy
   * the worker can transfer. Must run in the synchronous step window
   * (touches the heap).
   */
  snapshotModifiers(
    perAtomTarget: { category: ModifierCategory; name: string } | null,
    particleCount: number,
  ): {
    modifiers: EngineModifier[];
    perAtom: EnginePerAtom | null;
    radii: Float32Array | null;
    groups: { names: string[]; masks: Uint32Array };
  } {
    this.native.syncModifiers();
    const infos = this.native.listModifiers();
    const radii = this.readRadii();
    const visible = infos.filter(
      (i) =>
        i.name !== this.radiusFlagName &&
        i.name !== this.radiusName &&
        !i.name.startsWith(this.groupPrefix),
    );
    const modifiers = visible.map((info) => this.readModifier(info));
    const activeGroups = new Map(
      [...this.groups].filter(
        ([, group]) =>
          this.trySyncModifier("variable", group.flag)?.scalar === 1,
      ),
    );
    for (const [name] of activeGroups) {
      modifiers.push({
        name,
        category: "compute",
        type: ModifierType.ComputeOther,
        style: "group/membership",
        isPerAtom: true,
        hasScalar: false,
        clearPerSync: false,
        xLabel: "",
        yLabel: "Membership",
        scalar: 0,
        series: [],
      });
    }
    const perAtom = this.readPerAtom(perAtomTarget, visible);
    const groups = this.readGroups(activeGroups, particleCount);
    return { modifiers, perAtom, radii, groups };
  }

  private readRadii() {
    if (this.trySyncModifier("variable", this.radiusFlagName)?.scalar !== 1)
      return null;
    if (!this.trySyncModifier("variable", this.radiusName)) return null;
    return new Float32Array(this.perAtomView("variable", this.radiusName));
  }

  private readModifier(info: ModifierInfo): EngineModifier {
    const snap = this.trySyncModifier(info.category, info.name);
    const series = (snap?.series ?? []).map(({ name, label, x, y }) => ({
      name,
      label,
      x: heapView(this.module.HEAPF32, x, x.length).slice(),
      y: heapView(this.module.HEAPF32, y, y.length).slice(),
    }));
    return {
      name: info.name,
      category: info.category,
      type: modifierType(info.category, info.style),
      style: info.style,
      isPerAtom: snap?.isPerAtom ?? info.isPerAtom,
      hasScalar: snap?.hasScalar ?? info.hasScalar,
      clearPerSync: snap?.clearPerSync ?? info.clearPerSync,
      ...modifierAxisLabels(
        info.category,
        info.style,
        snap?.xLabel ?? info.xLabel,
        snap?.yLabel ?? info.yLabel,
        this.unitStyle,
      ),
      scalar: snap?.scalar ?? 0,
      series,
    };
  }

  private perAtomView(category: ModifierCategory, name: string) {
    const view = this.native.getModifierPerAtom(category, name);
    return heapView(this.module.HEAPF64, view, view.length);
  }

  private readPerAtom(
    target: { category: ModifierCategory; name: string } | null,
    infos: ModifierInfo[],
  ): EnginePerAtom | null {
    if (!target) return null;
    const { category, name } = target;
    const info = infos.find((i) => i.category === category && i.name === name);
    if (!info?.isPerAtom) return null;
    return { category, name, values: this.perAtomView(category, name).slice() };
  }

  private readGroups(
    activeGroups: ReadonlyMap<string, { values: string }>,
    particleCount: number,
  ) {
    // One compact bitset per atom supports changing the selected group while
    // paused without entering the asyncify-suspended engine.
    const names = [...activeGroups.keys()];
    const masks = new Uint32Array(names.length ? particleCount : 0);
    for (let bit = 0; bit < names.length; bit++) {
      const flag = 1 << bit;
      const name = names[bit];
      if (name === `${GROUP_LABEL_PREFIX}all`) {
        for (let i = 0; i < particleCount; i++) masks[i] |= flag;
      } else {
        this.addGroupMask(masks, activeGroups.get(name)!.values, flag);
      }
    }
    return { names, masks };
  }

  private addGroupMask(masks: Uint32Array, variable: string, flag: number) {
    if (!this.trySyncModifier("variable", variable)) return;
    const values = this.perAtomView("variable", variable);
    for (let i = 0; i < masks.length; i++) if (values[i]) masks[i] |= flag;
  }
}
