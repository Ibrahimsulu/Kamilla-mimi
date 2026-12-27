import { useLayoutEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { createGardenPlants, createHeartTargets, createBillboardGeometry, FIELD_SPAN, GARDEN_AZIMUTH, GARDEN_DISTANCE, GARDEN_ELEVATION } from '../utils/gardenLayout'
import { makeGardenBackdrop } from './gardenBackdrop'
import { makeHeartDrips } from './heartDrips'
import { createHeartAnatomy } from '../utils/heartAnatomy'
import { makeAnatomicalHeart, heartMotionGLSL, tissueColorGLSL } from './anatomicalHeart'
import { makeMeadowAtlas } from './meadowAtlas'

const TILE = 256
const COLUMNS = 4
const ROWS = 3
const FRAME = 10.5
const CENTER_Y = 3.6
const GARDEN_LAYER = 1

// Capture the mature word mesh from four sides and three elevations, including
// below the flower so that the mirror sees its underside. Each tile has a clear margin.
function makeCapture(geometry, solid) {
  const target = new THREE.WebGLRenderTarget(COLUMNS * TILE, ROWS * TILE, {
    minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true,
  })
  target.scissorTest = true
  const uniforms = { ...solid.uniforms }
  for (const name of ['uGrow', 'uAssemble', 'uBudScale', 'uBloom', 'uLeaf', 'uLeafOpen']) {
    uniforms[name] = { value: 1 }
  }
  uniforms.uSway = { value: 0 }
  const material = new THREE.ShaderMaterial({
    vertexShader: solid.vertexShader, fragmentShader: solid.fragmentShader,
    defines: { GARDEN_CAPTURE: 1 }, uniforms, side: THREE.DoubleSide,
  })
  const rose = new THREE.Mesh(geometry, material)
  rose.frustumCulled = false
  const scene = new THREE.Scene()
  scene.add(rose)
  const half = FRAME / 2
  const camera = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 40)
  const clearColor = new THREE.Color()

  function drawTile(renderer, index) {
    const column = index % COLUMNS
    const row = Math.floor(index / COLUMNS)
    const az = column * Math.PI * 2 / COLUMNS
    const el = (row - 1) * Math.PI / 3
    camera.position.set(18 * Math.cos(el) * Math.sin(az), CENTER_Y + 18 * Math.sin(el), 18 * Math.cos(el) * Math.cos(az))
    camera.lookAt(0, CENTER_Y, 0)
    target.viewport.set(column * TILE, row * TILE, TILE, TILE)
    target.scissor.copy(target.viewport)

    const previous = renderer.getRenderTarget()
    const face = renderer.getActiveCubeFace()
    const mip = renderer.getActiveMipmapLevel()
    const alpha = renderer.getClearAlpha()
    renderer.getClearColor(clearColor)
    try {
      renderer.setRenderTarget(target)
      renderer.setClearColor(0x000000, 0)
      renderer.clear()
      renderer.render(scene, camera)
    } finally {
      renderer.setRenderTarget(previous, face, mip)
      renderer.setClearColor(clearColor, alpha)
    }
  }

  return { target, drawTile, dispose() { target.dispose(); material.dispose() } }
}

function makeGarden(texture, meadow, anatomy, uniforms) {
  const { plants, kinds } = createGardenPlants()
  const { points, info } = createHeartTargets(plants, anatomy)
  const geometry = createBillboardGeometry()
  geometry.setAttribute('plant', new THREE.InstancedBufferAttribute(plants, 4))
  geometry.setAttribute('species', new THREE.InstancedBufferAttribute(kinds, 1))
  geometry.setAttribute('heart', new THREE.InstancedBufferAttribute(points, 4))
  geometry.setAttribute('heartInfo', new THREE.InstancedBufferAttribute(info, 4))
  geometry.instanceCount = kinds.length - 1

  const az = GARDEN_AZIMUTH * Math.PI / 180
  const front = new THREE.Vector2(Math.sin(az), Math.cos(az))
  const anchor = front.clone().multiplyScalar(GARDEN_DISTANCE * Math.cos(GARDEN_ELEVATION * Math.PI / 180))
  const material = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uRose: { value: texture }, uMeadow: { value: meadow }, uFieldAnchor: { value: anchor } },
    transparent: true, depthWrite: true,
    vertexShader: `
      attribute vec4 plant, heart, heartInfo;
      attribute float species;
      uniform float uGarden, uMorph, uBeat, uTime;
      uniform vec2 uFieldAnchor;
      ${heartMotionGLSL}
      varying vec2 vUv, vView;
      varying float vFade, vTint, vGather, vMist, vLight, vTissue;
      varying vec2 vPlant;
      void main() {
        const float span = ${FIELD_SPAN.toFixed(2)};
        vec2 anchor = mix(cameraPosition.xz, uFieldAnchor, smoothstep(0., 0.05, uMorph));
        vec2 root = plant.xy + span * floor((anchor - plant.xy) / span + 0.5);
        float distanceAcross = length(root - cameraPosition.xz);
        float delay = 0.065 * min(length(root) / (0.60 * span), 1.) + 0.042 * heart.w;
        float p = smoothstep(delay, 0.92 + 0.08 * heart.w, uMorph);
        float arch = sin(3.141593 * p);
        float twist = 0.13 * arch;
        vec2 rising = mat2(cos(twist), sin(twist), -sin(twist), cos(twist)) * root;

        vec3 target = heartWorld(contractHeart(heart.xyz, uBeat));
        vec2 xz = mix(target.xz, rising, pow(1. - p, 1.65));
        float y = mix(${CENTER_Y} * plant.z, target.y, p) + arch * (4. + 0.025 * min(length(root), 360.));
        vec3 center = vec3(xz.x, y, xz.y);
        vec3 eye = normalize(cameraPosition - center);
        float az = atan(eye.x, eye.z);
        vec3 right = vec3(cos(az), 0., -sin(az));
        vec3 up = cross(eye, right);
        float size = mix(plant.z, (0.225 + 0.095 * heart.w) * (1. + 0.085 * uBeat), p);
        vec3 world = center + (right * position.x + up * position.y) * ${FRAME} * size;
        float breeze = sin(0.9 * uTime + 0.038 * root.x + 0.027 * root.y + plant.w);
        world.xz += vec2(0.30,0.13) * breeze * pow(position.y+0.5,2.) * (1.-p) * smoothstep(0.,0.8,uGarden);
        vUv = position.xy + 0.5;
        vPlant = vec2(species, floor(4.*fract(plant.w/6.2831853)));
        float elevation = clamp(asin(clamp(eye.y, -1., 1.)) / 1.04719755 + 1., 0., 2.);
        vView = vec2(fract((az - plant.w) / 6.283185307 + 1.) * ${COLUMNS.toFixed(1)}, mix(elevation, 2., p));
        float opening = smoothstep(0., 0.16, uGarden * 1.20 - min(length(root) / (span * 0.64), 1.));
        float edge = 1. - smoothstep(0.38 * span, 0.485 * span, distanceAcross);
        float eyeDepth = -(viewMatrix * vec4(center, 1.)).z;
        float nearFade = mix(1., smoothstep(12., 36., eyeDepth), smoothstep(0., 0.18, p) * (1. - smoothstep(0.82, 1., p)));
        vFade = opening * mix(edge, 1., smoothstep(0.08, 0.70, p)) * nearFade * (1. - smoothstep(0.78 + 0.035*heart.w,1.,p));
        vMist = (1. - p) * 0.86 * smoothstep(38., 0.46 * span, distanceAcross);
        float drift = 0.5 + 0.5 * sin(root.x * 0.043 + root.y * 0.029 + sin(root.y * 0.06));
        vTint = 0.82 * drift + 0.18 * heart.w;
        vGather = p;
        vTissue = heartInfo.w;
        vec3 normal = normalize(heartInfo.xyz);
        vLight = 0.48 + 0.69 * max(dot(normal, normalize(vec3(-0.50, 0.64, 0.82))), 0.) + 0.13 * uBeat;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
      }`,
    fragmentShader: `
      uniform sampler2D uRose, uMeadow;
      ${tissueColorGLSL}
      uniform vec3 uHaze;
      varying vec2 vUv, vView;
      varying float vFade, vTint, vGather, vMist, vLight, vTissue;
      varying vec2 vPlant;
      vec4 sampleView(vec2 cell) {
        vec2 tile = vec2(mod(cell.x, ${COLUMNS.toFixed(1)}), min(cell.y, ${(ROWS - 1).toFixed(1)}));
        vec2 inset = (vUv * ${(TILE - 1).toFixed(1)} + 0.5) / ${TILE.toFixed(1)};
        return texture2D(uRose, (tile + inset) / vec2(${COLUMNS.toFixed(1)}, ${ROWS.toFixed(1)}));
      }
      void main() {
        if (vFade <= 0.) discard;
        vec3 ink;
        float alpha;
        if (vPlant.x < 0.5) {
          vec2 cell = floor(vView), f = fract(vView);
          vec4 low = mix(sampleView(cell), sampleView(cell + vec2(1., 0.)), f.x);
          vec4 high = mix(sampleView(cell + vec2(0., 1.)), sampleView(cell + vec2(1., 1.)), f.x);
          vec4 rose = mix(low, high, f.y);
          alpha = smoothstep(0.025, 0.55, rose.a);
          ink = rose.rgb / max(rose.a, 0.025);
        } else {
          vec2 tile = vec2(vPlant.y,vPlant.x-1.);
          vec4 flora = texture2D(uMeadow,(tile + (vUv*255.+0.5)/256.)/4.);
          alpha = smoothstep(0.035,0.65,flora.a);
          ink = flora.rgb / max(0.45,mix(1.,flora.a,0.5));
        }
        alpha *= vFade;
        if (alpha < 0.012) discard;
        vec3 berry = ink * vec3(0.71, 0.65, 1.06);
        vec3 blush = ink + ink.r * vec3(0.07, 0.25, 0.16);
        float petals = (1. - step(0.5,vPlant.x)) * smoothstep(0.015, 0.15, ink.r - ink.g);
        vec3 moonlit = mix(ink, mix(berry, blush, vTint), petals) * vec3(0.68, 0.77, 0.98);
        vec3 field = mix(moonlit, uHaze, vMist);
        float grain = 0.72 + 0.28 * min(1.,max(max(ink.r,ink.g),ink.b)*2.);
        gl_FragColor = vec4(mix(field,tissueColor(vTissue)*vLight*grain,smoothstep(0.32,0.96,vGather)), alpha);
      }`,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  // Composite the last translucent petals over the tissue emerging beneath them.
  mesh.renderOrder = 1
  mesh.visible = false
  return mesh
}

export default function RoseGarden({ geometry, solid, atlas, uniforms, detailed }) {
  const renderer = useThree(state => state.gl)
  const viewCamera = useThree(state => state.camera)
  const root = useRef()
  const assets = useRef()

  useLayoutEffect(() => {
    const capture = makeCapture(geometry, solid)
    const anatomy = createHeartAnatomy()
    const meadow = makeMeadowAtlas()
    const heart = makeAnatomicalHeart(anatomy, uniforms, atlas)
    const mesh = makeGarden(capture.target.texture, meadow, anatomy, uniforms)
    const backdrop = makeGardenBackdrop(uniforms)
    const drips = makeHeartDrips(atlas, uniforms, anatomy)
    anatomy.dispose()
    // Once the ground covers the mirror, its offscreen camera can skip the
    // whole garden and the heart. Keep the same artwork in the viewer's camera.
    const alreadyEnabled = viewCamera.layers.isEnabled(GARDEN_LAYER)
    viewCamera.layers.enable(GARDEN_LAYER)
    heart.traverse(pass => pass.layers.set(GARDEN_LAYER))
    drips.layers.set(GARDEN_LAYER)
    const group = root.current
    const state = { capture, mesh, backdrop, heart, drips, surrounding: mesh.geometry.instanceCount, nextTile: 0 }
    assets.current = state
    group.add(backdrop, mesh, heart, drips)
    const reset = () => {
      state.nextTile = 0
      mesh.visible = heart.visible = drips.visible = false
    }
    renderer.domElement.addEventListener('webglcontextrestored', reset)
    return () => {
      renderer.domElement.removeEventListener('webglcontextrestored', reset)
      if (!alreadyEnabled) viewCamera.layers.disable(GARDEN_LAYER)
      group.remove(backdrop, mesh, heart, drips)
      for (const object of [backdrop, mesh, heart, drips]) {
        object.geometry.dispose()
        object.material.dispose()
      }
      for (const pass of heart.children) pass.material.dispose()
      meadow.dispose()
      capture.dispose()
      assets.current = null
    }
  }, [renderer, viewCamera, geometry, solid, atlas, uniforms])

  useFrame(({ camera, size }) => {
    const state = assets.current
    if (!state) return
    if (state.nextTile < COLUMNS * ROWS) {
      state.capture.drawTile(renderer, state.nextTile)
      state.nextTile++
    }
    const ready = state.nextTile === COLUMNS * ROWS && uniforms.uGarden.value > 0
    const morph = uniforms.uMorph.value
    const layer = uniforms.uGarden.value === 1 ? GARDEN_LAYER : 0
    state.backdrop.layers.set(layer)
    state.mesh.layers.set(layer)
    state.mesh.visible = ready && morph < 1
    state.heart.visible = ready && morph > 0.63
    const pooled = ready && (uniforms.uMorph.value > 0 || (uniforms.uGarden.value > 0.85 && camera.position.lengthSq() > 95 * 95))
    state.mesh.geometry.instanceCount = state.surrounding + Number(pooled)
    detailed.current.visible = !pooled
    state.drips.visible = ready && morph > 0.84 && uniforms.uHeartTime.value > 0
    state.drips.material.uniforms.uViewportHeight.value = size.height
  }, -2)

  return <group ref={root} />
}
