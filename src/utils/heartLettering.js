import * as THREE from 'three'
import { HEART_WORDS } from './gardenLayout'

// All three strings use the same type size. Trim the atlas' extra vertical
// padding using the measured ink height, including the descender in "you".
function heartLabels(atlas) {
  const entries = HEART_WORDS.map(word => atlas.entries.find(entry => entry.text === word))
  const lineHeight = Math.min(1, 1.25 * Math.max(...entries.map(entry => entry.inkHeight)))
  return entries.map((entry, id) => {
    const [left, bottom, right, top] = entry.uv
    const insetX = (right - left) / entry.aspect / 16
    const insetY = (top - bottom) * (1 - lineHeight) / 2
    return {
      id, aspect: (entry.aspect - 0.125) / lineHeight,
      uv: [left + insetX, bottom + insetY, right - insetX, top - insetY],
    }
  })
}

// Measure the actual meridians and rings. Equal steps in the original surface
// parameters would pinch the lettering at the apex and stretch it on the arch.
function measurePatch(position, { offset, rings, sides }) {
  const arcs = new Float64Array(rings + 1), loops = new Float64Array(rings + 1)
  const point = new THREE.Vector3(), neighbour = new THREE.Vector3()
  for (let r = 0; r <= rings; r++) {
    const start = offset + r * sides
    let step = 0
    for (let c = 0; c < sides; c++) {
      point.fromBufferAttribute(position, start + c)
      loops[r] += point.distanceTo(neighbour.fromBufferAttribute(position, start + (c + 1) % sides))
      if (r > 0) step += point.distanceTo(neighbour.fromBufferAttribute(position, start - sides + c))
    }
    if (r > 0) arcs[r] = arcs[r - 1] + step / sides
  }
  const length = arcs[rings]
  function ringAt(fraction) {
    const distance = THREE.MathUtils.clamp(fraction, 0, 1) * length
    let low = 0, high = rings
    while (low + 1 < high) {
      const mid = (low + high) >>> 1
      if (arcs[mid] < distance) low = mid
      else high = mid
    }
    return low + (distance - arcs[low]) / Math.max(1e-9, arcs[high] - arcs[low])
  }
  function circumference(fraction) {
    const r = ringAt(fraction), i = Math.min(rings - 1, Math.floor(r))
    return THREE.MathUtils.lerp(loops[i], loops[i + 1], r - i)
  }
  return { length, ringAt, circumference }
}

export function createHeartLettering(anatomy, atlas) {
  const labels = heartLabels(atlas)
  const meanAspect = labels.reduce((sum, label) => sum + label.aspect, 0) / labels.length
  const { position, normal, exposure, tissue } = anatomy.attributes
  const positions = [], normals = [], style = [], uvs = [], indices = []
  const rowSizes = [1.20, 0.94, 1.04, 0.92, 1.14, 0.96]

  for (const [part, patch] of anatomy.userData.patches.entries()) {
    const { rings, sides, lengthwise, offset } = patch
    const { length, ringAt, circumference } = measurePatch(position, patch)
    const across = lengthwise ? circumference(0.5) : length
    const pitch = lengthwise ? 0.044 : Math.min(0.056, Math.max(0.014, length * 0.080))
    const rows = Math.max(lengthwise ? 4 : 1, Math.round(across / pitch))
    const weight = r => lengthwise ? 1 : rowSizes[(r + part) % rowSizes.length]
    let weightSum = 0
    for (let r = 0; r < rows; r++) weightSum += weight(r)
    let rowStart = 0

    // Each letter strip follows the guide's triangles, including its normal and
    // contact shadow. The UVs stay fixed to these points throughout contraction.
    function vertex(axial, turn, u, v, label) {
      const r = ringAt(axial), row = Math.min(rings - 1, Math.floor(r))
      const c = (turn - Math.floor(turn)) * sides, col = Math.min(sides - 1, Math.floor(c))
      const dr = r - row, dc = c - col
      const a = offset + row * sides + col, b = offset + row * sides + (col + 1) % sides
      const lower = dr + dc <= 1
      const i = lower ? a : b + sides, j = lower ? a + sides : b, k = lower ? b : a + sides
      const wj = lower ? dr : 1 - dr, wk = lower ? dc : 1 - dc, wi = 1 - wj - wk
      for (let axis = 0; axis < 3; axis++) {
        positions.push(wi * position.array[3*i+axis] + wj * position.array[3*j+axis] + wk * position.array[3*k+axis])
        normals.push(wi * normal.array[3*i+axis] + wj * normal.array[3*j+axis] + wk * normal.array[3*k+axis])
      }
      style.push(wi * tissue.getX(i) + wj * tissue.getX(j) + wk * tissue.getX(k),
        wi * exposure.getX(i) + wj * exposure.getX(j) + wk * exposure.getX(k), label.id)
      uvs.push(THREE.MathUtils.lerp(label.uv[0], label.uv[2], u), THREE.MathUtils.lerp(label.uv[1], label.uv[3], v))
    }

    for (let row = 0; row < rows; row++) {
      const rowHeight = weight(row) / weightSum
      const along = lengthwise ? length : circumference(rowStart + rowHeight / 2)
      const count = Math.max(1, Math.round(along / (rowHeight * across * meanAspect)))
      const first = (row + part) % labels.length
      const labelAt = w => labels[(first + w) % labels.length]
      let total = 0
      for (let w = 0; w < count; w++) total += labelAt(w).aspect
      // Stagger adjacent lines so the spaces never form a vertical seam.
      const startTurn = (0.271 + 0.382 * row + part * 0.113) % 1
      let cursor = 0
      for (let w = 0; w < count; w++) {
        const label = labelAt(w), width = label.aspect / total
        const nx = Math.max(2, Math.ceil(width * (lengthwise ? rings : sides)))
        const ny = Math.max(1, Math.ceil(rowHeight * (lengthwise ? sides : rings)))
        const firstVertex = uvs.length / 2
        for (let iy = 0; iy <= ny; iy++) {
          const v = iy / ny, y = rowStart + rowHeight * v
          for (let ix = 0; ix <= nx; ix++) {
            const u = ix / nx, x = cursor + width * u
            if (lengthwise) {
              // The words run along narrow arteries and wrap around the open mouths.
              vertex(x, y + 0.085 * Math.sin(Math.PI * x), u, v, label)
            } else {
              const turn = startTurn - x
              const curve = 0.030 * Math.sin(Math.PI * y) * Math.sin(2 * Math.PI * turn + 2.1 * y)
              vertex(y + curve, turn, u, v, label)
            }
            if (ix < nx && iy < ny) {
              const a = firstVertex + iy * (nx + 1) + ix, b = a + nx + 1
              indices.push(a, a+1, b, b, a+1, b+1)
            }
          }
        }
        cursor += width
      }
      rowStart += rowHeight
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setIndex(indices)
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('inkStyle', new THREE.Float32BufferAttribute(style, 3))
  return geometry
}
