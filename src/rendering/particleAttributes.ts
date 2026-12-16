import type { Particles, Visualizer } from "omovi";
import {
  DynamicDrawUsage,
  InstancedBufferAttribute,
  type ShaderMaterial,
} from "three";

import {
  MAX_COLOR_CHANNEL,
  DEFAULT_RADIUS,
  RGB_CHANNELS,
} from "./particleStyles";

type Color = { r: number; g: number; b: number };
type Style = { color: Color; radius: number };
type AttributeState = {
  styles: Map<number, Style>;
  // First instance slot per ID; nextSlot chains further instances of the
  // same ID (periodic images), ending in -1.
  slots: Map<number, number>;
  nextSlot?: Int32Array;
  particles?: Particles;
  ids?: Float32Array;
  count?: number;
  color?: InstancedBufferAttribute;
  radius?: InstancedBufferAttribute;
  /** Per-slot hide flags (1 = drawn with zero radius); unset = none hidden. */
  hidden?: Uint8Array;
};
const states = new WeakMap<Visualizer, AttributeState>();
const patchedMaterials = new WeakSet<object>();

function replaceRequired(
  source: string,
  { before, after }: { before: string; after: string },
): string {
  if (!source.includes(before))
    throw new Error(
      "Unsupported omovi particle shader: update the attribute adapter.",
    );
  return source.replace(before, after);
}

/** omovi 0.25 uses the same radius expression for drawing and GPU picking. */
export function applyRadiusAttribute(source: string): string {
  return replaceRequired(
    replaceRequired(source, {
      before: "uniform sampler2D radiusTexture;",
      after: "attribute float atomRadius;",
    }),
    {
      before: "unpack(texture2D(radiusTexture, textureIndex))",
      after: "atomRadius",
    },
  );
}

function installShaders(visualizer: Visualizer) {
  const material = visualizer.materials.particles;
  const picking = (
    visualizer as unknown as {
      pickingHandler: { pickingMaterial: ShaderMaterial };
    }
  ).pickingHandler.pickingMaterial;
  if (!patchedMaterials.has(material)) {
    const originalCompile = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      originalCompile.call(material, shader, renderer);
      shader.vertexShader = applyRadiusAttribute(shader.vertexShader);
      shader.vertexShader =
        "attribute vec3 atomColor;\nvarying vec3 vAtomColor;\n" +
        replaceRequired(shader.vertexShader, {
          before: "void main() {",
          after: "void main() {\n vAtomColor = atomColor;",
        });
      shader.fragmentShader =
        "varying vec3 vAtomColor;\n" +
        replaceRequired(shader.fragmentShader, {
          before: "texture2D(colorTexture, textureIndex)",
          after: "vec4(vAtomColor, 1.0)",
        });
      shader.fragmentShader = shader.fragmentShader.replace(
        "uniform sampler2D colorTexture;",
        "",
      );
      delete shader.uniforms.colorTexture;
      delete shader.uniforms.radiusTexture;
    };
    material.customProgramCacheKey = () => "atomify-particle-attributes-v1";
    patchedMaterials.add(material);
  }
  picking.vertexShader = applyRadiusAttribute(picking.vertexShader);
  material.needsUpdate = true;
  picking.needsUpdate = true;
}

function styleFor(state: AttributeState, id: number) {
  let style = state.styles.get(id);
  if (!style) {
    style = {
      color: {
        r: MAX_COLOR_CHANNEL,
        g: MAX_COLOR_CHANNEL,
        b: MAX_COLOR_CHANNEL,
      },
      radius: DEFAULT_RADIUS,
    };
    state.styles.set(id, style);
  }
  return style;
}

function setColor(state: AttributeState, id: number, color: Color) {
  styleFor(state, id).color = color;
  let slot = state.slots.get(id) ?? -1;
  if (slot >= 0 && state.color) {
    for (; slot >= 0; slot = state.nextSlot![slot])
      state.color.setXYZ(
        slot,
        color.r / MAX_COLOR_CHANNEL,
        color.g / MAX_COLOR_CHANNEL,
        color.b / MAX_COLOR_CHANNEL,
      );
    state.color.needsUpdate = true;
  }
}

function setRadius(
  state: AttributeState,
  { id, radius }: { id: number; radius: number },
) {
  styleFor(state, id).radius = radius;
  let slot = state.slots.get(id) ?? -1;
  if (slot >= 0 && state.radius) {
    for (; slot >= 0; slot = state.nextSlot![slot])
      state.radius.setX(slot, state.hidden?.[slot] ? 0 : radius);
    state.radius.needsUpdate = true;
  }
}

/**
 * Keep this compatibility boundary in one place until omovi exposes instance
 * styles itself. Drawing and picking must consume the same radius attribute.
 * Fail explicitly on incompatible shader changes instead of rendering wrong
 * sizes or leaving click targets on the old texture path.
 */
export function installParticleAttributes(visualizer: Visualizer): void {
  if (states.has(visualizer)) return;
  installShaders(visualizer);
  const state: AttributeState = { styles: new Map(), slots: new Map() };
  states.set(visualizer, state);
  visualizer.setColor = (id, color) => {
    setColor(state, id, color);
    visualizer.forceRender = true;
  };
  visualizer.setRadius = (id, radius) => {
    setRadius(state, { id, radius });
    visualizer.forceRender = true;
  };
}

/** Refresh the ID-to-instance mapping before modifiers apply styles. */
export function syncParticleAttributes(
  visualizer: Visualizer | undefined,
  particles: Particles,
): void {
  const state = visualizer && states.get(visualizer);
  if (!state) return;
  if (state.particles !== particles) {
    state.particles = particles;
    state.ids = new Float32Array(particles.capacity);
    state.nextSlot = new Int32Array(particles.capacity);
    state.count = -1;
    state.color = new InstancedBufferAttribute(
      new Float32Array(particles.capacity * RGB_CHANNELS),
      RGB_CHANNELS,
    ).setUsage(DynamicDrawUsage);
    state.radius = new InstancedBufferAttribute(
      new Float32Array(particles.capacity),
      1,
    ).setUsage(DynamicDrawUsage);
    const geometry = particles.getGeometry();
    geometry.setAttribute("atomColor", state.color);
    geometry.setAttribute("atomRadius", state.radius);
  }
  if (
    state.count === particles.count &&
    particles.indices
      .subarray(0, particles.count)
      .every((id, i) => id === state.ids![i])
  )
    return;
  state.ids!.set(particles.indices.subarray(0, particles.count));
  state.count = particles.count;
  // Every radius is rewritten below, so earlier hide flags no longer apply.
  state.hidden = undefined;
  state.slots.clear();
  // Walk backwards so each ID's chain starts at its lowest slot.
  for (let i = particles.count - 1; i >= 0; i--) {
    const id = particles.indices[i];
    state.nextSlot![i] = state.slots.get(id) ?? -1;
    state.slots.set(id, i);
    const style = state.styles.get(id);
    const color = style?.color ?? {
      r: MAX_COLOR_CHANNEL,
      g: MAX_COLOR_CHANNEL,
      b: MAX_COLOR_CHANNEL,
    };
    state.color!.setXYZ(
      i,
      color.r / MAX_COLOR_CHANNEL,
      color.g / MAX_COLOR_CHANNEL,
      color.b / MAX_COLOR_CHANNEL,
    );
    state.radius!.setX(i, style?.radius ?? DEFAULT_RADIUS);
  }
  // Remove disappeared IDs so repeated runs don't retain unbounded style maps.
  for (const id of state.styles.keys())
    if (!state.slots.has(id)) state.styles.delete(id);
  state.color!.needsUpdate = true;
  state.radius!.needsUpdate = true;
}

/**
 * Hide instances by drawing them with zero radius, so whole atoms disappear
 * from both drawing and GPU picking while IDs and slots stay untouched.
 * `hidden[i]` follows the particles' array order; pass undefined to show all.
 * Call after syncParticleAttributes for the same frame.
 */
export function setHiddenParticles(
  visualizer: Visualizer | undefined,
  particles: Particles,
  hidden: Uint8Array | undefined,
): void {
  const state = visualizer ? states.get(visualizer) : undefined;
  if (!visualizer || !state || state.particles !== particles || !state.radius)
    return;
  const previous = state.hidden;
  if (!hidden && !previous) return;
  const changed = updateVisibility(particles, state, state.radius, hidden);
  if (hidden) {
    const flags = previous ?? new Uint8Array(particles.capacity);
    flags.set(hidden.subarray(0, particles.count));
    state.hidden = flags;
  } else {
    state.hidden = undefined;
  }
  if (changed) {
    state.radius.needsUpdate = true;
    visualizer.forceRender = true;
  }
}

function updateVisibility(
  particles: Particles,
  { styles, hidden: previous }: AttributeState,
  radiusAttribute: InstancedBufferAttribute,
  hidden: Uint8Array | undefined,
) {
  let changed = false;
  for (let i = 0; i < particles.count; i++) {
    const hide = hidden?.[i] ?? 0;
    if (hide === (previous?.[i] ?? 0)) continue;
    const radius = styles.get(particles.indices[i])?.radius ?? DEFAULT_RADIUS;
    radiusAttribute.setX(i, hide ? 0 : radius);
    changed = true;
  }
  return changed;
}
