import * as THREE from 'three'
import { LEAK_WORDS, createBillboardGeometry } from '../utils/gardenLayout'
import { sampleHeartSurface } from '../utils/heartAnatomy'
import { heartMotionGLSL } from './anatomicalHeart'

export function makeHeartDrips(atlas, uniforms, anatomy) {
  const count = 384
  const geometry = createBillboardGeometry()
  const { points, info } = sampleHeartSurface(anatomy, count, 812)
  const drops = new Float32Array(count * 4), rects = new Float32Array(count * 4)
  const labels = LEAK_WORDS.map(text => atlas.entries.find(entry => entry.text === text))
  for (let i = 0; i < count; i++) {
    const index = i % labels.length, entry = labels[index]
    drops.set([entry.aspect, index, (i * 0.618034) % 1, (i * 0.754878 + 0.31) % 1], i*4)
    rects.set(entry.uv, i*4)
  }
  for (const [name, data] of [['drop',drops],['rect',rects],['sourcePoint',points],['sourceNormal',info]]) {
    geometry.setAttribute(name, new THREE.InstancedBufferAttribute(data, 4))
  }
  geometry.instanceCount = count

  const material = new THREE.ShaderMaterial({
    uniforms: { uInk: { value: atlas.texture }, uHeartTime: uniforms.uHeartTime, uBeat: uniforms.uBeat, uMorph: uniforms.uMorph, uViewportHeight: { value: 720 } },
    transparent: true, depthWrite: false,
    vertexShader: `
      attribute vec4 drop, rect, sourcePoint, sourceNormal;
      uniform float uHeartTime, uBeat, uMorph, uViewportHeight;
      varying vec2 vUv;
      varying float vAlpha, vWarm;
      ${heartMotionGLSL}
      void main() {
        vUv = mix(rect.xy, rect.zw, position.xy + 0.5);
        vWarm = drop.y;
        float seed = sourcePoint.w, cycle = 3.8 + 2.4 * drop.w;
        float elapsed = uHeartTime - cycle * drop.z;
        float age = mod(max(0.,elapsed),cycle), life = 2.45 + 0.85 * seed;
        if (elapsed < 0. || age >= life) {
          vAlpha = 0.; gl_Position = vec4(2.,2.,0.,1.); return;
        }
        float t = age / life, slip = 1. - exp(-1.6 * age);
        vec3 start = contractHeart(sourcePoint.xyz, uBeat * (1. - smoothstep(0.,0.55,age)));
        vec3 center = heartWorld(start);
        vec3 outward = heartDirection(sourceNormal.xyz);
        center += outward * (0.43 + (3.4 + 3.2 * drop.z) * slip);
        center.xz += vec2(sin(6.283*seed + age),cos(6.283*drop.w + 0.8*age)) * (0.3 + 1.05*t) * slip;
        center.y -= age * (0.5 + 0.6 * seed) + age * age * (1.55 + 0.9 * drop.w);
        vec4 mv = viewMatrix * vec4(center,1.);
        float unitPerPixel = 2. * max(0.,-mv.z) / (max(1.,uViewportHeight)*projectionMatrix[1][1]);
        float height = max(1.05 + 0.60 * seed, min(2.15, (6.4 + 1.8 * seed) * unitPerPixel));
        vec2 card = position.xy * height * vec2(drop.x,1. + 0.15*slip);
        float lean = (drop.z-0.5)*0.32 + 0.09*sin(2.*age + 6.*seed);
        mv.xy += mat2(cos(lean),sin(lean),-sin(lean),cos(lean))*card;
        gl_Position = projectionMatrix * mv;
        vAlpha = (0.68 + 0.31 * seed) * smoothstep(0.,0.20,age) * (1.-smoothstep(0.67,1.,t)) * smoothstep(0.84,0.985,uMorph);
      }`,
    fragmentShader: `
      uniform sampler2D uInk;
      varying vec2 vUv;
      varying float vAlpha, vWarm;
      void main() {
        float ink = texture2D(uInk,vUv).a * vAlpha;
        if (ink < 0.012) discard;
        gl_FragColor = vec4(mix(vec3(1.0,0.48,0.57),vec3(1.03,0.77,0.60),vWarm),ink);
      }`,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.visible = false
  mesh.renderOrder = 3
  return mesh
}
