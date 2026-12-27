import * as THREE from 'three'
import { FIELD_SPAN, ROW_SPACING, pathGLSL } from '../utils/gardenLayout'

// Sample the sky and the ground along the same camera ray. This keeps the
// horizon continuous at every orbit angle without exposing the edge of a plane.
export function makeGardenBackdrop(uniforms) {
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `
      varying vec3 vRay;
      void main() {
        vec2 slope = position.xy / vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
        vRay = vec3(slope, -1.) * mat3(viewMatrix);
        gl_Position = vec4(position.xy, 0., 1.);
      }`,
    fragmentShader: `
      uniform mat4 projectionMatrix;
      uniform float uTime, uGarden, uMorph;
      uniform vec3 uHaze;
      varying vec3 vRay;
      ${pathGLSL}

      // Scatter stars in cells intersecting a sphere. A world direction always
      // finds the same star, including when the camera orbits across the poles.
      vec3 starHash(vec3 cell) {
        vec3 h = fract(cell * vec3(0.1031, 0.1030, 0.0973));
        h += dot(h, h.yxz + 33.33);
        return fract((h.xxy + h.yzz) * h.zyx);
      }
      vec3 starLayer(vec3 dir, float frequency, vec3 offset, float pixelAngle) {
        vec3 cell = dir * frequency + offset;
        vec3 seed = starHash(floor(cell));
        vec3 delta = fract(cell) - (0.25 + 0.50 * seed);
        float radial = dot(delta, dir);
        float shell = 1. - smoothstep(0.05, 0.155, abs(radial));
        vec3 tangent = delta - radial * dir;
        float distance2 = dot(tangent, tangent);
        float rank = fract(dot(seed, vec3(17.93, 43.23, 29.38)));
        float radius = mix(0.023, 0.052, rank * rank);
        float pixel = pixelAngle * frequency;
        float variance = radius * radius + 0.20 * pixel * pixel;
        float core = radius * radius / variance * exp(-0.5 * distance2 / variance);
        float halo = 0.038 * pow(rank, 6.) * exp(-0.065 * distance2 / variance);
        // Fade the halo to zero inside its own cell for a continuous sky.
        float falloff = 1. - smoothstep(0.18 * 0.18, 0.24 * 0.24, dot(delta, delta));
        float twinkle = 0.93 + 0.07 * sin(uTime * (0.4 + 0.65 * seed.x) + 52. * seed.y);
        vec3 tint = mix(vec3(0.63, 0.80, 1.10), vec3(1.08, 0.88, 0.70), smoothstep(0.57, 0.97, seed.z));
        return tint * (core + halo) * shell * falloff * mix(0.22, 1.18, rank * rank) * twinkle;
      }
      vec3 nightSky(vec3 dir, float pixelAngle, float lift, vec3 horizon) {
        float bearing = atan(dir.x, dir.z);
        float ridge = 0.010 + 0.005 * sin(13. * bearing) + 0.004 * sin(28. * bearing + 0.6);
        float clearSky = mix(smoothstep(ridge + 0.002, ridge + 0.075, dir.y), 1., lift);
        float nearHorizon = exp(-8. * abs(dir.y)) * (1. - 0.68 * lift);
        vec3 sky = mix(vec3(0.002, 0.004, 0.015), horizon, nearHorizon);
        float hills = (1. - smoothstep(ridge - 0.003, ridge + 0.003, dir.y)) * (1. - lift);
        sky = mix(sky, 0.72 * horizon, hills * smoothstep(0., 0.004, dir.y));
        if (clearSky <= 0.) return sky;

        float latitude = dot(dir, normalize(vec3(0.32, 0.64, -0.74)));
        float wisp = sin(dot(dir, vec3(15., -11., 18.))) + 0.5 * sin(dot(dir, vec3(27., 19., -24.)));
        float band = (latitude + 0.024 * wisp) / 0.105;
        sky += clearSky * exp(-band * band) * (0.72 + 0.18 * wisp) * vec3(0.010, 0.012, 0.025);
        vec3 stars = starLayer(dir, 44., vec3(51.37, 77.63, 63.24), pixelAngle);
        stars += 0.58 * starLayer(dir, 99., vec3(143.2, 139.47, 120.6), pixelAngle);
        return sky + clearSky * stars;
      }
      void main() {
        vec3 dir = normalize(vRay);
        float pixelAngle = max(length(dFdx(dir)), length(dFdy(dir)));
        float lift = smoothstep(0.52, 0.98, uMorph);
        vec3 horizon = mix(uHaze, vec3(0.009, 0.015, 0.037), lift);
        bool seesSky = dir.y >= -0.0001 || cameraPosition.y < 0.02 || uGarden <= 0.;
        vec3 skyColor = vec3(0.);
        if (seesSky || lift > 0.) skyColor = nightSky(dir, pixelAngle, lift, horizon);
        gl_FragDepth = 1.;
        if (seesSky) {
          gl_FragColor = vec4(skyColor, mix(0.74, 1., smoothstep(0., 0.72, uGarden)));
          return;
        }
        float travel = (0.02 - cameraPosition.y) / dir.y;
        // Soil sits just above the original mirror. Keep that depth as the
        // last flower beds lift and the sky becomes visible behind the heart.
        float eyeDepth = max(0.05, travel / length(vRay));
        float ndc = -projectionMatrix[2][2] + projectionMatrix[3][2] / eyeDepth;
        gl_FragDepth = clamp(0.5 * ndc + 0.5 - 0.0000002, 0., 1.);
        if (lift >= 1.) {
          gl_FragColor = vec4(skyColor, 1.);
          return;
        }
        vec3 land = cameraPosition + dir * travel;
        float d = length(land.xz - cameraPosition.xz);
        float bend = 9. * sin(12.566371 * land.z / ${FIELD_SPAN.toFixed(2)})
                   + 4. * sin(31.415927 * land.z / ${FIELD_SPAN.toFixed(2)});
        vec2 rows = vec2(land.x - bend, land.z) / ${ROW_SPACING.toFixed(2)};
        rows.x += 0.175 * cos(3.141593 * rows.y);
        vec2 cell = fract(rows) - 0.5;
        float spread = max(fwidth(rows.x), fwidth(rows.y));
        float heads = 1. - smoothstep(0.23, 0.49, length(cell));
        heads = mix(heads, 0.51, smoothstep(0.18, 0.8, spread));
        float drift = 0.5 + 0.5 * sin(land.x * 0.043 + land.z * 0.029 + sin(land.z * 0.06));
        vec3 moss = mix(vec3(0.008, 0.018, 0.022), vec3(0.022, 0.044, 0.039), 0.4 * heads + 0.55 * drift);
        vec3 farPetals = mix(vec3(0.105, 0.048, 0.097), vec3(0.23, 0.105, 0.19), drift);
        vec3 ground = mix(moss, mix(moss, farPetals, heads), smoothstep(210., 350., d));
        float border = pathDistance(land.xz);
        vec2 pebbles = floor(land.xz*3.2);
        float grain = fract(sin(dot(pebbles,vec2(12.9898,78.233)))*43758.5453);
        float gravel = 0.48 + (grain-0.5)*0.44*(1.-smoothstep(0.045,0.18,spread))
                            + 0.10*sin(0.42*land.x+sin(0.35*land.z));
        vec3 walk = mix(vec3(0.085,0.097,0.133),vec3(0.19,0.196,0.219),gravel);
        ground = mix(ground,walk,(1.-smoothstep(2.9,3.75,border))*(1.-smoothstep(300.,750.,d)));
        float mist = 1. - exp(-max(d - 85., 0.) / 260.);
        vec3 landColor = mix(mix(ground, vec3(0.007, 0.012, 0.026), smoothstep(0.06, 0.78, uMorph)), horizon, mist);
        float lake = mix(smoothstep(7., 17., length(land.xz)), 1., smoothstep(0.72, 1., uGarden));
        float coverage = uGarden * lake;
        gl_FragColor = vec4(mix(landColor, skyColor, lift), coverage);
      }`,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
  mesh.frustumCulled = false
  mesh.renderOrder = -1
  return mesh
}
