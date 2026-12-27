import * as THREE from 'three'
import { rng32 } from './typographyPlacement'

const TAU = 2 * Math.PI
const muscle = 0, atrium = 1, aorta = 2, pulmonary = 3, venaCava = 4
const artery = 5, vein = 6, lumen = 7, fat = 8

// An anterior view: the anatomical left ventricle tapers to the viewer's right.
// The coronary vessels below follow this surface, including its anterior groove.
function ventricle(t, angle) {
  const s = Math.sin(Math.PI * t)
  const radius = Math.pow(Math.max(0, s), 0.64) * (0.46 + 0.52 * t)
  const cx = 0.38 * (1 - t) ** 2 - 0.10 * t
  const groove = Math.exp(-((Math.sin((angle - septum(t)) / 2) / 0.095) ** 2))
  const c = Math.cos(angle), z = Math.sin(angle)
  return new THREE.Vector3(
    cx + radius * c * (1 + 0.05 * s * Math.cos(2 * angle)),
    -1.09 + 1.67 * t + 0.055 * c * s,
    -0.055 + radius * z * (0.75 + 0.09 * Math.max(z, 0) - 0.135 * groove + 0.035 * Math.cos(2 * angle + 1.6 * t))
  )
}

function septum(t) { return 1.18 + 0.62 * t - 0.23 * Math.sin(Math.PI * t) }

// Sample nearby tissue once, while the model is built. The small contact
// shadows stay attached where an artery crosses muscle or two vessels meet.
function contactShadows(geometry) {
  const { position, normal } = geometry.attributes, indices = geometry.index.array
  const cell = 0.04
  geometry.computeBoundingBox()
  const box = geometry.boundingBox, origin = box.min.clone().addScalar(-0.46)
  const size = box.max.clone().sub(origin).addScalar(0.46).divideScalar(cell).ceil()
  const grid = new Uint8Array(size.x*size.y*size.z), result = new Float32Array(position.count)
  const index = (x,y,z) => Math.floor((x-origin.x)/cell) + size.x*(Math.floor((y-origin.y)/cell) + size.y*Math.floor((z-origin.z)/cell))
  const p = new THREE.Vector3(), n = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), dir = new THREE.Vector3()
  for (let i=0; i<position.count; i++) {
    p.fromBufferAttribute(position,i)
    grid[index(p.x,p.y,p.z)] = 1
  }
  for (let i=0;i<indices.length;i+=3) {
    p.fromBufferAttribute(position,indices[i]).add(a.fromBufferAttribute(position,indices[i+1])).add(b.fromBufferAttribute(position,indices[i+2])).multiplyScalar(1/3)
    grid[index(p.x,p.y,p.z)] = 1
  }
  const steps = [0.064,0.099,0.145,0.21,0.30]
  const rays = [[0,0],[0.9,0],[-0.9,0],[0,0.9],[0,-0.9]]
  for (let i=0;i<position.count;i++) {
    p.fromBufferAttribute(position,i); n.fromBufferAttribute(normal,i)
    a.set(Math.abs(n.y) < 0.9 ? 0 : 1,Math.abs(n.y) < 0.9 ? 1 : 0,0).cross(n).normalize()
    b.crossVectors(n,a)
    let shelter = 0
    for (const [x,y] of rays) {
      dir.copy(n).addScaledVector(a,x).addScaledVector(b,y).normalize()
      for (const d of steps) {
        if (grid[index(p.x+d*dir.x,p.y+d*dir.y,p.z+d*dir.z)]) { shelter += 1.05-1.85*d; break }
      }
    }
    result[i] = 1 - 0.72 * shelter / rays.length
  }
  return new THREE.BufferAttribute(result,1)
}

export function createHeartAnatomy() {
  const positions = [], indices = [], tissues = [], patches = []
  function patch(rings, sides, tissue, point, lengthwise = false) {
    const offset = tissues.length
    patches.push({ offset, rings, sides, lengthwise })
    for (let row = 0; row <= rings; row++) {
      for (let col = 0; col < sides; col++) {
        const p = point(row / rings, TAU * col / sides, row)
        positions.push(p.x, p.y, p.z)
        tissues.push(typeof tissue === 'function' ? tissue(row / rings) : tissue)
        if (row < rings) {
          const a = offset + row * sides + col, b = offset + row * sides + (col + 1) % sides
          indices.push(a, a + sides, b, a + sides, b + sides, b)
        }
      }
    }
  }
  patch(58, 88, muscle, ventricle)

  function chamber(center, axes, tilt, puckers = 0, tissue = atrium) {
    patch(26, 48, tissue, (t, a) => {
      const lat = (t - 0.5) * Math.PI, r = Math.cos(lat)
      const folds = 1 + puckers * r * (Math.sin(3 * a + 2 * lat) + 0.4 * Math.cos(6 * a - lat))
      const x = axes[0] * r * Math.cos(a) * folds, y = axes[1] * Math.sin(lat)
      return new THREE.Vector3(center[0] + x * Math.cos(tilt) - y * Math.sin(tilt),
        center[1] + x * Math.sin(tilt) + y * Math.cos(tilt), center[2] + axes[2] * r * Math.sin(a) * folds)
    })
  }
  chamber([-0.49, 0.21, -0.035], [0.28, 0.365, 0.32], -0.14, 0.023) // right atrium
  chamber([0.21, 0.38, -0.24], [0.43, 0.24, 0.30], 0.10)
  chamber([-0.39, 0.43, 0.18], [0.24, 0.125, 0.23], 0.30, 0.085) // right auricle
  chamber([0.45, 0.37, 0.19], [0.25, 0.115, 0.19], -0.40, 0.115) // left auricle
  chamber([-0.135, 0.175, 0.20], [0.235, 0.32, 0.27], -0.16, 0.012, muscle) // right ventricular outflow

  // An open vessel has a rounded rim, a darker inner wall and a recessed lumen.
  function vessel(points, r0, r1, tissue, open = false, insertion = 0) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => p.isVector3 ? p : new THREE.Vector3(...p)))
    const rings = Math.max(8, Math.ceil(curve.getLength() * 28)), sides = r0 < 0.05 ? 10 : 32
    const frames = curve.computeFrenetFrames(rings, false), centers = curve.getSpacedPoints(rings)
    function ring(row, angle, radius, along = 0) {
      return centers[row].clone().addScaledVector(frames.normals[row], radius * Math.cos(angle))
        .addScaledVector(frames.binormals[row], -radius * Math.sin(angle)).addScaledVector(frames.tangents[row], along)
    }
    const wall = insertion ? t => tissue + 0.42 * (1 - THREE.MathUtils.smoothstep(t, 0.05, insertion)) : tissue
    patch(rings, sides, wall, (t, a, row) => {
      const contour = 1 + 0.023 * Math.cos(3*a + 2*t) + 0.014 * Math.sin(5*a - 3*t)
      return ring(row, a, THREE.MathUtils.lerp(r0, r1, t) * (1 + (contour - 1)*Math.sin(Math.PI*t)))
    }, true)
    if (open) {
      patch(5, sides, tissue, (t, a) => ring(rings, a, r1 * (1 - 0.27 * t), 0.09 * r1 * Math.sin(Math.PI * t)))
      patch(4, sides, lumen, (t, a) => ring(rings, a, r1 * (0.73 - 0.10 * t), -0.85 * r1 * t))
      patch(2, sides, lumen, (t, a) => ring(rings, a, r1 * 0.63 * (1 - t), -r1 * (0.85 + 0.05 * t)))
    }
  }
  vessel([[-0.59,0.27,-0.09],[-0.62,0.54,-0.12],[-0.64,0.77,-0.10],[-0.66,0.91,-0.035]], 0.132, 0.105, venaCava, true)
  vessel([[-0.49,0.04,-0.13],[-0.55,-0.12,-0.18],[-0.50,-0.34,-0.23]], 0.125, 0.095, venaCava, true)
  for (const side of [-1, 1]) {
    for (const y of [0.24, 0.43]) {
      vessel([[0.13,y,-0.31],[0.14+0.28*side,y+0.035,-0.38],[0.12+0.55*side,y+0.065,-0.44]], 0.08, 0.065, aorta, true)
    }
  }

  // The arch passes behind the pulmonary trunk and gives rise to three branches.
  vessel([[-0.18,0.24,0.08],[-0.24,0.53,0.09],[-0.24,0.76,0.07],[-0.13,0.89,0.015],
    [0.065,0.93,-0.085],[0.29,0.82,-0.19],[0.36,0.59,-0.29],[0.32,0.22,-0.36]], 0.174, 0.139, aorta)
  vessel([[-0.17,0.83,0.055],[-0.235,0.98,0.05],[-0.30,1.095,0.08],[-0.37,1.17,0.12]], 0.090, 0.074, aorta, true)
  vessel([[0.005,0.89,-0.035],[-0.005,1.03,-0.025],[0.002,1.16,0.0],[-0.015,1.255,0.055]], 0.065, 0.055, aorta, true)
  vessel([[0.185,0.85,-0.13],[0.225,0.99,-0.135],[0.295,1.10,-0.115],[0.33,1.18,-0.06]], 0.073, 0.058, aorta, true)
  vessel([[-0.18,-0.08,0.21],[-0.16,0.09,0.32],[-0.115,0.25,0.371],[-0.05,0.39,0.375],
    [0.09,0.532,0.32],[0.25,0.625,0.20],[0.46,0.665,0.086],[0.615,0.687,0.092],[0.69,0.706,0.14]], 0.185, 0.093, pulmonary, true, 0.48)
  vessel([[0.19,0.60,0.16],[0.07,0.62,-0.005],[-0.24,0.61,-0.12],[-0.54,0.61,-0.18]], 0.11, 0.085, pulmonary, true)

  function surface(t, angle, offset) {
    const p = ventricle(t, angle)
    const along = ventricle(t + 0.0005, angle).sub(ventricle(t - 0.0005, angle))
    const around = ventricle(t, angle + 0.0005).sub(ventricle(t, angle - 0.0005))
    return p.addScaledVector(along.cross(around).normalize(), offset)
  }
  function coronary(t0, t1, angleAt, r0, r1, tissue, offset) {
    const points = Array.from({ length: 17 }, (_, i) => {
      const f = i / 16, t = THREE.MathUtils.lerp(t0, t1, f)
      return surface(t, angleAt(t, f), offset)
    })
    vessel(points, r0, r1, tissue)
  }
  coronary(0.87,0.13,septum,0.043,0.011,fat,0.004)
  coronary(0.89,0.10,septum,0.022,0.006,artery,0.030)
  coronary(0.84,0.16,t => septum(t)+0.105,0.018,0.005,vein,0.018)
  coronary(0.85,0.59,(_,f) => 1.75+2.7*f+0.09*Math.sin(7*f),0.022,0.009,artery,0.017)
  coronary(0.85,0.62,(_,f) => 1.75-2.2*f-0.06*Math.sin(6*f),0.028,0.010,fat,0.006)
  coronary(0.85,0.62,(_,f) => 1.75-2.2*f-0.06*Math.sin(6*f),0.015,0.007,artery,0.021)
  for (let i = 0; i < 8; i++) {
    const side = i % 2 ? -1 : 1, t0 = 0.74 - 0.075 * i
    const angleAt = (t,f) => septum(t) + (side > 0 ? 0.09 : -0.015) + side * (0.92 * f + 0.075 * Math.sin((1.7+0.13*i) * Math.PI * f))
    const t1 = Math.max(0.065,t0-0.18-0.052*Math.sin(i))
    coronary(t0,t1,angleAt,0.012,0.0035,side > 0 ? vein : artery,0.010)
    for (const f of [0.37,0.65]) {
      const join = THREE.MathUtils.lerp(t0,t1,f), angle = angleAt(join,f)
      coronary(join,Math.max(0.045,join-0.085),(_,u) => angle+side*(0.15*u + 0.07*Math.sin(u*4.3)),0.0063,0.0017,side > 0 ? vein : artery,0.008)
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('tissue', new THREE.Float32BufferAttribute(tissues, 1))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.setAttribute('exposure', contactShadows(geometry))
  geometry.userData.patches = patches
  return geometry
}

// Stratified triangle-area sampling keeps emitters and converging flowers on the
// same three-dimensional surfaces that the viewer can orbit. Skip the vessel interiors.
export function sampleHeartSurface(geometry, count, seed) {
  const random = rng32(seed), faces = [], areas = []
  const { position, normal, tissue } = geometry.attributes, indices = geometry.index.array
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3()
  let area = 0
  for (let i = 0; i < indices.length; i += 3) {
    const i0 = indices[i], i1 = indices[i+1], i2 = indices[i+2]
    if (tissue.getX(i0) === lumen) continue
    a.fromBufferAttribute(position,i0); b.fromBufferAttribute(position,i1); c.fromBufferAttribute(position,i2)
    const weight = b.sub(a).cross(c.sub(a)).length() * 0.5
    if (weight < 1e-10) continue
    area += weight
    faces.push(i); areas.push(area)
  }
  const points = new Float32Array(count * 4), info = new Float32Array(count * 4)
  let face = 0
  for (let i = 0; i < count; i++) {
    const at = (i + random()) / count * area
    while (face + 1 < areas.length && areas[face] < at) face++
    const root = Math.sqrt(random()), f = random()
    const weights = [1-root, root*(1-f), root*f]
    a.set(0,0,0); n.set(0,0,0)
    for (let k = 0; k < 3; k++) {
      const index = indices[faces[face] + k]
      a.addScaledVector(b.fromBufferAttribute(position, index), weights[k])
      n.addScaledVector(b.fromBufferAttribute(normal, index), weights[k])
    }
    a.toArray(points, i*4); points[i*4+3] = random()
    n.normalize().toArray(info, i*4); info[i*4+3] = tissue.getX(indices[faces[face]])
  }
  return { points, info }
}
