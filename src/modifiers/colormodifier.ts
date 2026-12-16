import type { Particles, Visualizer } from "omovi";
import { GROUP_LABEL_PREFIX } from "../utils/lammpsGroups";
import Modifier, { ModifierProps } from "./modifier";
import { ModifierInput, ModifierOutput } from "./types";
import { perAtomValues } from "../wasm/engineFrame";
import colormap from "colormap";
import { AtomType } from "../utils/atomtypes";
import * as THREE from "three";
import { MAX_COLOR_CHANNEL, DEFAULT_RADIUS } from "../rendering/particleStyles";
import { realParticleCount } from "./periodicImages";

const COLORMAP_SHADES = 72;
const defaultAtomTypes: AtomType[] = [
  {
    shortname: "1",
    fullname: "1",
    radius: 1.2,
    color: new THREE.Color(255, 102, 102),
  },
  {
    shortname: "2",
    fullname: "2",
    radius: 1.2,
    color: new THREE.Color(102, 102, 255),
  },
  {
    shortname: "3",
    fullname: "3",
    radius: 1.2,
    color: new THREE.Color(255, 255, 0),
  },
  {
    shortname: "4",
    fullname: "4",
    radius: 1.2,
    color: new THREE.Color(255, 102, 255),
  },
  {
    shortname: "5",
    fullname: "5",
    radius: 1.2,
    color: new THREE.Color(102, 255, 51),
  },
  {
    shortname: "6",
    fullname: "6",
    radius: 1.2,
    color: new THREE.Color(204, 255, 179),
  },
  {
    shortname: "7",
    fullname: "7",
    radius: 1.2,
    color: new THREE.Color(179, 0, 255),
  },
  {
    shortname: "8",
    fullname: "8",
    radius: 1.2,
    color: new THREE.Color(51, 255, 255),
  },
  {
    shortname: "9",
    fullname: "9",
    radius: 1.2,
    color: new THREE.Color(247, 247, 247),
  },
  {
    shortname: "10",
    fullname: "10",
    radius: 1.2,
    color: new THREE.Color(255, 102, 102),
  },
  {
    shortname: "11",
    fullname: "11",
    radius: 1.2,
    color: new THREE.Color(102, 102, 255),
  },
  {
    shortname: "12",
    fullname: "12",
    radius: 1.2,
    color: new THREE.Color(255, 255, 0),
  },
  {
    shortname: "13",
    fullname: "13",
    radius: 1.2,
    color: new THREE.Color(255, 102, 255),
  },
  {
    shortname: "14",
    fullname: "14",
    radius: 1.2,
    color: new THREE.Color(102, 255, 51),
  },
  {
    shortname: "15",
    fullname: "15",
    radius: 1.2,
    color: new THREE.Color(204, 255, 179),
  },
  {
    shortname: "16",
    fullname: "16",
    radius: 1.2,
    color: new THREE.Color(179, 0, 255),
  },
  {
    shortname: "17",
    fullname: "17",
    radius: 1.2,
    color: new THREE.Color(51, 255, 255),
  },
  {
    shortname: "18",
    fullname: "18",
    radius: 1.2,
    color: new THREE.Color(247, 247, 247),
  },
];

class ColorModifier extends Modifier {
  public computeName?: string;
  private previousColoringMethod?: string;
  // Last per-atom compute we asked the backend to stream; only re-request on
  // change so we don't spam the worker each render cycle.
  private lastRequestedCompute: string | null | undefined = undefined;

  // Min/max tracking over time
  public globalMinValue: number = Infinity;
  public globalMaxValue: number = -Infinity;

  // Custom min/max values (if set, override computed values)
  public customMinValue?: number;
  public customMaxValue?: number;

  // Flag to reset global min/max
  public resetMinMax: boolean = false;

  // Colormap selection
  public colormap: string = "jet";

  constructor({ name, active }: ModifierProps) {
    super({ name, active });
    this.computeName = undefined;
  }

  // Get the effective min/max values (custom or global)
  public getEffectiveMinValue(): number {
    if (this.computeName?.startsWith(GROUP_LABEL_PREFIX)) return 0;
    return this.customMinValue !== undefined
      ? this.customMinValue
      : this.globalMinValue;
  }

  public getEffectiveMaxValue(): number {
    if (this.computeName?.startsWith(GROUP_LABEL_PREFIX)) return 1;
    return this.customMaxValue !== undefined
      ? this.customMaxValue
      : this.globalMaxValue;
  }

  // Reset global min/max values
  public resetGlobalMinMax(): void {
    this.globalMinValue = Infinity;
    this.globalMaxValue = -Infinity;
    this.resetMinMax = false;
  }

  private updateRange(perAtomArray: Float64Array) {
    // Reset global min/max if requested
    if (this.resetMinMax) {
      this.resetGlobalMinMax();
    }

    // Calculate min/max for current timestep
    let currentMinValue = Infinity;
    let currentMaxValue = -Infinity;
    for (let i = 0; i < perAtomArray.length; i++) {
      const value = perAtomArray[i];
      currentMinValue = Math.min(currentMinValue, value);
      currentMaxValue = Math.max(currentMaxValue, value);
    }

    // Update global min/max values
    this.globalMinValue = Math.min(this.globalMinValue, currentMinValue);
    this.globalMaxValue = Math.max(this.globalMaxValue, currentMaxValue);
  }

  private colorByValue(
    visualizer: Visualizer,
    particles: Particles,
    perAtomArray: Float64Array,
  ) {
    this.updateRange(perAtomArray);
    const colors = colormap({
      colormap: this.colormap,
      nshades: COLORMAP_SHADES,
      format: "float",
      alpha: 1,
    });

    // Use effective min/max for coloring
    const effectiveMinValue = this.getEffectiveMinValue();
    const effectiveMaxValue = this.getEffectiveMaxValue();

    // Avoid division by zero
    const range = effectiveMaxValue - effectiveMinValue;
    const validRange = range > 0 ? range : 1;

    perAtomArray.forEach((value, index) => {
      const realIndex = particles.indices[index];

      // Clamp value to effective range
      const clampedValue = Math.max(
        effectiveMinValue,
        Math.min(effectiveMaxValue, value),
      );

      const colorIndex = Math.floor(
        ((clampedValue - effectiveMinValue) / validRange) * (colors.length - 1),
      );

      const color = colors[colorIndex];
      visualizer.setColor(realIndex, {
        r: MAX_COLOR_CHANNEL * color[0],
        g: MAX_COLOR_CHANNEL * color[1],
        b: MAX_COLOR_CHANNEL * color[2],
      });
    });
  }

  runByProperty = (input: ModifierInput, output: ModifierOutput) => {
    const { visualizer } = input.renderState;
    const { particles } = output;
    if (!visualizer || !particles) return;
    const { computeName } = this;
    if (!computeName || !input.computes[computeName]?.isPerAtom)
      return this.runByType(input, output);

    // Group membership or the streamed per-atom values from the latest frame;
    // empty until the worker has streamed a newly selected compute.
    const perAtomArray = perAtomValues(input.frame, computeName).subarray(
      0,
      realParticleCount(particles.count, output.imageShifts),
    );

    this.colorByValue(visualizer, particles, perAtomArray);
    this.previousColoringMethod = "property";
  };

  private styleParticles(
    input: ModifierInput,
    particles: Particles,
    visualizer: Visualizer,
    shifts: ModifierOutput["imageShifts"],
  ) {
    const particleStyles = input.renderState.particleStyles;
    const nativeRadii = input.frame.radii;

    // Periodic images share their atom's ID, so styling the real particles
    // styles every image too.
    const count = realParticleCount(particles.count, shifts);
    for (let i = 0; i < count; i++) {
      const realIndex = particles.indices[i];
      const type = particles.types[i];
      let atomType = particleStyles[type];
      if (!atomType) {
        atomType = defaultAtomTypes[type % defaultAtomTypes.length];
      }
      const radius = nativeRadii
        ? nativeRadii[i] * input.renderState.particleRadius
        : DEFAULT_RADIUS * input.renderState.particleRadius * atomType.radius;
      visualizer.setRadius(realIndex, radius);
      visualizer.setColor(realIndex, {
        r: atomType.color.r,
        g: atomType.color.g,
        b: atomType.color.b,
      });
    }
  }

  runByType = (
    input: ModifierInput,
    output: ModifierOutput,
    _everything: boolean = false,
  ) => {
    if (
      (this.previousColoringMethod === "type" && !output.colorsDirty) ||
      !input.renderState.visualizer
    ) {
      return;
    }
    if (!output.particles) {
      return;
    }
    const particles = output.particles;
    this.styleParticles(
      input,
      particles,
      input.renderState.visualizer,
      output.imageShifts,
    );
    this.previousColoringMethod = "type";
  };

  run = (input: ModifierInput, output: ModifierOutput) => {
    // Ask the engine to stream (or stop streaming) per-atom values for the
    // selected compute in its frames.
    const target = this.computeName ?? null;
    if (target !== this.lastRequestedCompute) {
      this.lastRequestedCompute = target;
      input.lammps?.setPerAtomModifier?.("compute", target);
    }
    if (this.computeName) {
      this.runByProperty(input, output);
    } else {
      this.runByType(input, output);
    }
  };
}

export default ColorModifier;
