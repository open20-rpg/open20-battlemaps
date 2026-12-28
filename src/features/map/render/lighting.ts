import {
  Container,
  GlProgram,
  type Renderer,
  Mesh,
  MeshGeometry,
  RenderTexture,
  Shader,
  type Texture,
  UniformGroup,
} from "pixi.js"
import { hexToPixiColor } from "../../../lib/colors"
import { type MapEntity } from "../model/types"
import { lightReach, type RenderEnv, selectionAsset } from "./entities"
import { lightFalloffTexture } from "./generated"
import { maskResolution, type Composite, type MapBox } from "./painted"

const num = (v: unknown, fallback: number): number => (typeof v === "number" ? v : fallback)

/** Brightest a spot can get, in times its own color: what the overbright passes reach. */
export const MAX_LIGHT = 8

type Rgb = [number, number, number]

/** A hex color as 0..1 channels. */
export function lightRgb(hex: string): Rgb {
  const c = hexToPixiColor(hex).color
  return [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255]
}

/**
 * What a light adds per channel where its texture has alpha `alpha`, as a
 * factor of the color beneath. Intensity counts twice, as in Dungeondraft
 * (measured on maps lit at 0.5 to 4): it scales the light's color and also
 * the alpha it's added with, which tops out at 1. So half the intensity is a
 * quarter of the light, and past 1 the bright core grows. LIGHT_FRAGMENT is
 * the same formula on the GPU.
 */
export function lightGain(color: number, alpha: number, intensity: number): number {
  return color * intensity * Math.min(1, alpha * intensity)
}

/**
 * How many times the map is doubled past its own colors (each pass reaches
 * twice as bright as the last, up to MAX_LIGHT) for lights this strong.
 */
export function overbrightPasses(ambient: Rgb, lights: readonly { intensity: number }[]): number {
  const peak = lights.reduce((sum, l) => sum + l.intensity * Math.min(1, l.intensity), 0)
  const max = Math.min(MAX_LIGHT, Math.max(...ambient) + peak)
  return Math.max(0, Math.ceil(Math.log2(max)))
}

const VERTEX = /* glsl */ `#version 300 es
in vec2 aPosition;
in vec2 aUV;
out vec2 vUV;

uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

void main(void) {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vUV = aUV;
}
`

const HEAD = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 finalColor;
uniform sampler2D uTex;
`

/** One light (see lightGain); uScale fits the light map's range. */
const LIGHT_FRAGMENT = /* glsl */ `${HEAD}
// Not "uColor": Pixi sets one of its own on every mesh.
uniform vec3 uLight;
uniform float uIntensity;
uniform float uScale;

void main(void) {
  vec4 t = texture(uTex, vUV);
  vec3 rgb = t.a > 0.0 ? t.rgb / t.a : vec3(0.0);
  finalColor = vec4(rgb * uLight * uIntensity * min(1.0, t.a * uIntensity) * uScale, 1.0);
}
`

/** One direction of a Gaussian blur, uStep texels apart. */
const BLUR_FRAGMENT = /* glsl */ `${HEAD}
uniform vec2 uStep;

void main(void) {
  vec4 sum = vec4(0.0);
  float total = 0.0;
  for (int i = -6; i <= 6; i++) {
    float k = float(i) / 3.0;
    float w = exp(-0.5 * k * k);
    sum += texture(uTex, vUV + uStep * float(i)) * w;
    total += w;
  }
  finalColor = sum / total;
}
`

/**
 * The light map over the scene, drawn with the "multiply" blend mode
 * (src × dst + dst × (1 − src alpha)). The first pass (uPass 0) darkens: it
 * multiplies by the light up to 1. The others brighten: with no alpha the
 * same blend is dst × (1 + src), so each doubles what's past 1, 2 and 4.
 */
const APPLY_FRAGMENT = /* glsl */ `${HEAD}
uniform float uPass;
uniform float uScale;

void main(void) {
  vec3 light = texture(uTex, vUV).rgb / uScale;
  finalColor = uPass < 0.5
    ? vec4(min(light, 1.0), 1.0)
    : vec4(clamp(light / exp2(uPass - 1.0) - 1.0, 0.0, 1.0), 0.0);
}
`

const programs = new Map<string, GlProgram>()
function program(name: string, fragment: string): GlProgram {
  const known = programs.get(name)
  if (known) return known
  const made = GlProgram.from({
    vertex: VERTEX,
    fragment,
    name,
    preferredFragmentPrecision: "highp",
  })
  programs.set(name, made)
  return made
}

type Uniforms = ConstructorParameters<typeof UniformGroup>[0]

/** A textured rectangle drawn by `fragment`. */
function quad(
  name: string,
  fragment: string,
  texture: Texture,
  uniforms: Uniforms,
  [x, y, w, h]: [number, number, number, number],
): Mesh<MeshGeometry, Shader> {
  return new Mesh({
    geometry: new MeshGeometry({
      positions: new Float32Array([x, y, x + w, y, x + w, y + h, x, y + h]),
      uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
      indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
    }),
    shader: new Shader({
      glProgram: program(name, fragment),
      resources: { uTex: texture.source, lightUniforms: new UniformGroup(uniforms) },
    }),
  })
}

const f32 = (value: number) => ({ value, type: "f32" as const })

/** A mesh's geometry and shader are its own here (its textures aren't). */
function destroyQuad(mesh: Mesh<MeshGeometry, Shader>): void {
  mesh.shader?.destroy()
  mesh.geometry.destroy()
  mesh.destroy()
}

/** Whether the light map can hold values past 1 (nearly every GPU). */
function floatTargets(renderer: Renderer): boolean {
  const context = (renderer as { context?: { extensions?: { colorBufferFloat?: unknown } } })
    .context
  return !!context?.extensions?.colorBufferFloat
}

/**
 * The light map: a map-sized render texture filled with the ambient color,
 * with every light added on top, then multiplied over the scene. Lights add
 * up past 1, so they also brighten a map with a white ambient (the default),
 * in the map's own colors, exactly as Dungeondraft draws them.
 * Lights with Shadow on reach only what walls, closed doors and
 * light-blocking objects let them see (model/lightBlock.ts).
 */
export function lightingComposite(
  lights: readonly MapEntity[],
  ambient: string,
  /** How soft the shadows' edges are: blur in tiles (0 = hard). */
  softness: number,
  /** Settings › Performance: mask detail (fraction) and blur passes (0: none). */
  quality: { maskDetail: number; blurQuality: number },
  map: MapBox,
  renderer: Renderer,
  env: RenderEnv,
): Composite {
  const res = Math.max(2, maskResolution(map, quality.maskDetail))
  const float = floatTargets(renderer)
  // Without float targets the range is squeezed into the 8 bits there are.
  const scale = float ? 1 : 1 / MAX_LIGHT
  const width = map.width * res
  const height = map.height * res
  const target = () =>
    RenderTexture.create({ width, height, format: float ? "rgba16float" : "rgba8unorm" })
  let rt = target()

  const stage = new Container()
  stage.scale.set(res)
  stage.position.set(width, 0)
  const quads: Mesh<MeshGeometry, Shader>[] = []
  for (const light of lights) {
    const { id } = selectionAsset(light.params.style)
    const range = num(light.params.range, 5)
    const color = light.params.color
    const mesh = quad(
      "light",
      LIGHT_FRAGMENT,
      env.tex(id) ?? lightFalloffTexture(),
      {
        uLight: {
          value: new Float32Array(lightRgb(typeof color === "string" ? color : "#eccd8b")),
          type: "vec3<f32>",
        },
        uIntensity: f32(num(light.params.intensity, 1)),
        uScale: f32(scale),
      },
      [-range, -range, range * 2, range * 2],
    )
    mesh.position.set(-light.position.x, light.position.y)
    mesh.rotation = (light.rotation * Math.PI) / 180
    mesh.blendMode = "add"
    quads.push(mesh)
    stage.addChild(mesh)
    // Walls and closed doors cast its shadows: it lights only what it sees.
    const reach = lightReach(light, env)
    if (reach) {
      stage.addChild(reach)
      mesh.mask = reach
    }
  }
  const base = lightRgb(ambient)
  renderer.render({
    container: stage,
    target: rt,
    clear: true,
    clearColor: [base[0] * scale, base[1] * scale, base[2] * scale, 1],
  })
  quads.forEach(destroyQuad)
  stage.destroy({ children: true })

  // Shadows are cut with hard polygons at this coarse resolution: blurred
  // (once, here; Effects › Shadows sets how much) they get a soft edge
  // instead of jagged steps. Not a Pixi filter: those work in 8 bits, which
  // would cut everything past 1.
  if (softness > 0 && quality.blurQuality > 0 && lights.length > 0) {
    // Samples a third of the blur's width apart, three widths' worth in all.
    const step = (softness * res) / 3
    for (const [dx, dy] of [
      [step / width, 0],
      [0, step / height],
    ]) {
      const next = target()
      const pass = quad(
        "light-blur",
        BLUR_FRAGMENT,
        rt,
        { uStep: { value: new Float32Array([dx, dy]), type: "vec2<f32>" } },
        [0, 0, width, height],
      )
      pass.blendMode = "none"
      renderer.render({ container: pass, target: next, clear: true })
      destroyQuad(pass)
      rt.destroy(true)
      rt = next
    }
  }

  const view = new Container()
  const passes = overbrightPasses(
    base,
    lights.map((l) => ({ intensity: num(l.params.intensity, 1) })),
  )
  const applied = Array.from({ length: passes + 1 }, (_, i) => {
    const mesh = quad("light-apply", APPLY_FRAGMENT, rt, { uPass: f32(i), uScale: f32(scale) }, [
      -map.width,
      0,
      map.width,
      map.height,
    ])
    mesh.blendMode = "multiply"
    view.addChild(mesh)
    return mesh
  })
  return {
    view,
    dispose: () => {
      applied.forEach(destroyQuad)
      view.destroy()
      rt.destroy(true)
    },
  }
}
