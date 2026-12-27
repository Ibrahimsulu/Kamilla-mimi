import * as THREE from 'three'
import { GARDEN_AZIMUTH, HEART_HEIGHT, HEART_SIZE } from '../utils/gardenLayout'
import { createHeartLettering } from '../utils/heartLettering'

// The lettering, arriving plants and surface droplets share one deformation.
export const heartMotionGLSL = `
  const vec2 cardiacFront = vec2(${Math.sin(GARDEN_AZIMUTH * Math.PI / 180).toFixed(8)}, ${Math.cos(GARDEN_AZIMUTH * Math.PI / 180).toFixed(8)});
  vec3 contractHeart(vec3 p, float beat) {
    float ventricle = 1. - smoothstep(0.03, 0.79, p.y);
    float twist = -0.095 * ventricle * beat;
    p.xz = mat2(cos(twist), sin(twist), -sin(twist), cos(twist)) * p.xz;
    p.xz *= 1. + mix(0.032, -0.108, ventricle) * beat;
    p.y += (0.024 + ventricle * (0.021 - 0.096 * p.y)) * beat;
    return p;
  }
  vec3 heartDirection(vec3 local) {
    vec2 ground = vec2(cardiacFront.y, -cardiacFront.x) * local.x + cardiacFront * local.z;
    return vec3(ground.x, local.y, ground.y);
  }
  vec3 heartWorld(vec3 p) {
    return vec3(0., ${HEART_HEIGHT.toFixed(1)}, 0.) + ${HEART_SIZE.toFixed(1)} * heartDirection(p);
  }`

export const tissueColorGLSL = `
  vec3 tissueColor(float id) {
    if (id < 0.5) return vec3(0.36, 0.035, 0.047);
    if (id < 1.5) return vec3(0.29, 0.034, 0.054);
    if (id < 2.5) return vec3(0.48, 0.081, 0.058);
    if (id < 3.5) return vec3(0.165, 0.098, 0.166);
    if (id < 4.5) return vec3(0.108, 0.068, 0.112);
    if (id < 5.5) return vec3(0.63, 0.108, 0.046);
    if (id < 6.5) return vec3(0.115, 0.088, 0.185);
    if (id < 7.5) return vec3(0.062, 0.012, 0.023);
    return vec3(0.52, 0.23, 0.112);
  }`

export function makeAnatomicalHeart(anatomy, uniforms, atlas) {
  const geometry = createHeartLettering(anatomy, atlas)
  const heartUniforms = { ...uniforms, uHeartInk: { value: atlas.texture } }
  const vertexShader = `
    invariant gl_Position;
    attribute vec3 inkStyle;
    uniform float uBeat, uMorph;
    varying vec2 vUv;
    varying vec3 vStyle, vLocal, vNormal, vEye;
    ${heartMotionGLSL}
    void main() {
      vLocal = position;
      vStyle = inkStyle;
      vUv = uv;
      float forming = 1. - smoothstep(0.63, 0.985, uMorph);
      vec3 base = contractHeart(position,uBeat);
      vec3 local = base * (1. + 0.065 * forming);
      local.y -= forming * 0.075;
      vec3 world = heartWorld(local);
      vec3 n = normalize(normal);
      vec3 axis = abs(n.y) < 0.92 ? vec3(0.,1.,0.) : vec3(1.,0.,0.);
      vec3 tangent = normalize(cross(axis,n)), bitangent = cross(n,tangent);
      vNormal = normalize(cross(contractHeart(position+0.002*tangent,uBeat)-base, contractHeart(position+0.002*bitangent,uBeat)-base));
      vec3 eye = cameraPosition - world;
      vEye = vec3(dot(eye.xz, vec2(cardiacFront.y,-cardiacFront.x)),eye.y,dot(eye.xz,cardiacFront));
      gl_Position = projectionMatrix * viewMatrix * vec4(world,1.);
    }`
  const reveal = `
    uniform float uMorph;
    varying vec3 vLocal;
    float formation() {
      float band = 0.5 + 0.5 * sin(6.*vLocal.x + 4.*vLocal.y + 2.*sin(5.*vLocal.z));
      return smoothstep(0.63 + 0.10*band, 0.94 + 0.045*band, uMorph);
    }`
  const material = new THREE.ShaderMaterial({
    uniforms: heartUniforms, vertexShader, transparent: true, depthWrite: false,
    side: THREE.DoubleSide, forceSinglePass: true,
    fragmentShader: `
      uniform sampler2D uHeartInk;
      uniform float uBeat;
      varying vec2 vUv;
      varying vec3 vStyle, vNormal, vEye;
      ${reveal}
      ${tissueColorGLSL}
      void main() {
        float ink = texture2D(uHeartInk,vUv).a;
        float coverage = min(1.,1.45*ink) * formation();
        if (coverage < 0.012) discard;
        vec3 n = normalize(vNormal), eye = normalize(vEye);
        vec3 key = normalize(vec3(-0.56,0.72,0.92));
        float diffuse = max(dot(n,key),0.);
        float rim = pow(1.-abs(dot(n,eye)),1.8);
        vec3 tint = tissueColor(vStyle.x) * vec3(1.25,1.40,1.38) + vec3(0.27,0.11,0.15);
        float phrase = vStyle.z;
        if (phrase < 0.5) tint = mix(tint,vec3(1.0,0.35,0.40),0.21);
        else if (phrase < 1.5) tint = mix(tint,vec3(0.84,0.44,0.64),0.25);
        else tint = mix(tint,vec3(1.05,0.72,0.58),0.37);
        if (vStyle.x > 6.5 && vStyle.x < 7.5) tint *= 0.58;
        float light = (0.65 + 0.52*diffuse) * mix(0.72,1.,vStyle.y);
        vec3 col = tint * (light + 0.045*uBeat) + vec3(0.14,0.057,0.075)*rim;
        gl_FragColor = vec4(col,coverage);
      }`,
  })
  const letters = new THREE.Mesh(geometry, material)
  letters.frustumCulled = false
  letters.visible = false

  // Only the ink writes colour. A separate depth pass keeps words on the far
  // wall of a chamber from appearing backwards in the spaces between letters.
  const depth = new THREE.ShaderMaterial({
    uniforms: heartUniforms, vertexShader, transparent: true, colorWrite: false, depthWrite: true,
    side: THREE.DoubleSide, forceSinglePass: true,
    polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2,
    fragmentShader: `
      ${reveal}
      void main() {
        float threshold = fract(52.9829189 * fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715))));
        if (formation() <= threshold) discard;
        gl_FragColor = vec4(0.);
      }`,
  })
  const occluder = new THREE.Mesh(geometry, depth)
  occluder.frustumCulled = false
  occluder.renderOrder = -0.5
  letters.add(occluder)
  return letters
}
