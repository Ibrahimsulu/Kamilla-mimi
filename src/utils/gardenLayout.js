import * as THREE from 'three'
import { rng32 } from './typographyPlacement'
import { sampleHeartSurface } from './heartAnatomy'

const CELLS = 144
export const ROW_SPACING = 5.4
export const FIELD_SPAN = CELLS * ROW_SPACING
export const GARDEN_DISTANCE = 121
export const GARDEN_AZIMUTH = 242
export const GARDEN_ELEVATION = 9.5
export const HEART_DISTANCE = 177
export const HEART_SIZE = 38
export const HEART_HEIGHT = 62
export const BEAT_SECONDS = 0.88
export const LEAK_WORDS = ['kamilla', 'mimi']
export const HEART_WORDS = [...LEAK_WORDS, 'i love you']

export function heartbeat(seconds) {
  const phase = (seconds / BEAT_SECONDS) % 1
  const pulse = (at, width) => Math.exp(-(((phase - at) / width) ** 2))
  return pulse(0.17, 0.078) + 0.53 * pulse(0.39, 0.095)
}

const yaw = GARDEN_AZIMUTH * Math.PI / 180
const frontX = Math.sin(yaw), frontZ = Math.cos(yaw)
const pathOffset = d => -8 + 13 * Math.sin(0.034 * d - 0.55) + 9 * Math.sin(0.013 * d + 0.64)

export const pathGLSL = `
  vec2 gardenAxes(vec2 p) {
    return vec2(dot(p, vec2(${frontZ.toFixed(8)}, ${(-frontX).toFixed(8)})), dot(p, vec2(${frontX.toFixed(8)}, ${frontZ.toFixed(8)})));
  }
  float pathDistance(vec2 p) {
    vec2 garden = gardenAxes(p);
    return abs(garden.x - (-8. + 13. * sin(0.034 * garden.y - 0.55) + 9. * sin(0.013 * garden.y + 0.64)));
  }`

export function createGardenPlants() {
  const random = rng32(236), plants = [], kinds = []
  const add = (x, z, scale, kind) => { plants.push(x, z, scale, 2 * Math.PI * random()); kinds.push(kind) }
  const az = 236 * Math.PI / 180
  for (let row = 0; row < CELLS; row++) {
    const v = (row + 0.5 - CELLS / 2) * ROW_SPACING
    const bend = 9 * Math.sin(4 * Math.PI * v / FIELD_SPAN) + 4 * Math.sin(10 * Math.PI * v / FIELD_SPAN)
    for (let col = 0; col < CELLS; col++) {
      const x = (col + 0.5 - CELLS / 2 + 0.35 * (row % 2) + 0.45 * (random() - 0.5)) * ROW_SPACING + bend
      const z = v + (random() - 0.5) * 0.55 * ROW_SPACING
      const along = x * frontX + z * frontZ, side = x * frontZ - z * frontX
      const trail = Math.abs(side - pathOffset(along))
      const exit = x * Math.sin(az) + z * Math.cos(az)
      if (Math.hypot(x,z) < 10 || trail < 3.4 || (exit > 0 && exit < 52 && Math.abs(x*Math.cos(az)-z*Math.sin(az)) < 3.2)) continue
      const bed = Math.sin(side * 0.078 + 1.6 * Math.sin(along * 0.044)) + 0.62 * Math.sin(along * 0.139 + side * 0.053)
      const dice = random()
      let kind = 0
      if (trail < 8 || bed > 0.93) kind = dice < 0.80 ? 2 : 1
      else if (bed < -0.79) kind = dice < 0.78 ? 1 : 3
      else if (dice < 0.095) kind = 3
      add(x, z, (kind === 0 ? 0.59 : 0.65) + 0.32 * random(), kind)
    }
  }
  // Pairs of cypresses mark bends in the walk and give the horizon a scale.
  for (let d = -350; d < 73; d += 37 + 12 * random()) {
    for (const side of [-1, 1]) {
      const along = d + random() * 5, across = pathOffset(along) + side * (8 + 2.5 * random())
      if (Math.hypot(along, across) > 20) add(frontX*along + frontZ*across, frontZ*along - frontX*across, 1.3 + 0.52*random(), 4)
    }
  }
  plants.push(0,0,1,0); kinds.push(0)
  return { plants: new Float32Array(plants), kinds: new Float32Array(kinds) }
}

// Neighbouring beds feed neighbouring parts of the silhouette, so the field
// folds inward in sweeps instead of sending every flower across every other one.
export function createHeartTargets(plants, anatomy) {
  const count = plants.length / 4, samples = sampleHeartSurface(anatomy, count, 483)
  const order = angles => Array.from(angles.keys()).sort((a,b) => angles[a] - angles[b])
  const from = new Float32Array(count), to = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    const j = i*4, x = plants[j], z = plants[j+1]
    from[i] = Math.atan2(x*frontZ-z*frontX, -x*frontX-z*frontZ) + 0.075 * Math.sin(plants[j+3])
    to[i] = Math.atan2(samples.points[j], samples.points[j+1]-0.02) + 0.075 * (samples.points[j+3]-0.5)
  }
  const src = order(from), dst = order(to), points = new Float32Array(plants.length), info = new Float32Array(plants.length)
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 4; k++) {
      points[src[i]*4+k] = samples.points[dst[i]*4+k]
      info[src[i]*4+k] = samples.info[dst[i]*4+k]
    }
  }
  return { points, info }
}

export function createBillboardGeometry() {
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.setIndex([0, 1, 2, 2, 3, 0])
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    -0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0,
  ], 3))
  return geometry
}
