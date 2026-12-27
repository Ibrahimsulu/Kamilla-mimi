import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { STEM } from '../utils/petalCoordinates'
import { HEART_DISTANCE } from '../utils/gardenLayout'

const DEG = Math.PI / 180

/**
 * Scripted cinematography while the flower grows (values tweened by the master timeline),
 * then hands over to mouse/touch orbit and zoom.
 */
export default function CameraController({ cam, uniforms, free }) {
  const { camera, size } = useThree()
  const aspect = size.width / Math.max(1, size.height)
  const framing = Math.max(0.12, Math.min(1, 0.95 * aspect))
  const heartFraming = Math.max(0.12, Math.min(1, 1.38 * aspect))
  const controls = useRef()
  const target = useRef(new THREE.Vector3(0, 1, 0))
  const curve = useMemo(() => new THREE.CubicBezierCurve3(STEM.P0, STEM.P1, STEM.P2, STEM.P3), [])
  const tmp = useMemo(() => new THREE.Vector3(), [])

  const view = useMemo(() => new URLSearchParams(window.location.search).get('view')?.split(',').map(Number), [])

  useFrame(() => {
    if (free) return
    if (view) Object.assign(cam, { radius: view[0], az: view[1], el: view[2], ty: view[3], follow: 0 })
    // follow the bud as the stem lifts it; keep the whole sculpture in frame on any aspect
    curve.getPoint(uniforms.uGrow.value, tmp)
    tmp.y += 0.3 + 0.5 * uniforms.uBudScale.value
    const fixed = new THREE.Vector3(0, cam.ty, 0)
    target.current.copy(fixed).lerp(tmp, cam.follow)
    // Keep the viewer inside the field on a narrow screen. Fit the entire
    // central rose and, later, the heart and falling names into the portrait.
    const fieldZoom = THREE.MathUtils.lerp(1 / framing, 1, uniforms.uGarden.value)
    const r = cam.radius * THREE.MathUtils.lerp(fieldZoom, 1 / heartFraming, THREE.MathUtils.smoothstep(uniforms.uMorph.value, 0, 1))
    const az = cam.az * DEG, el = cam.el * DEG
    camera.position.set(
      target.current.x + r * Math.cos(el) * Math.sin(az),
      Math.max(0.25, target.current.y + r * Math.sin(el)),
      target.current.z + r * Math.cos(el) * Math.cos(az)
    )
    camera.lookAt(target.current)
  })

  useEffect(() => {
    if (free && controls.current) {
      controls.current.target.copy(target.current)
      controls.current.update()
    }
  }, [free])

  return (
    <OrbitControls
      ref={controls}
      enabled={free}
      enableDamping
      dampingFactor={0.06}
      minDistance={2.5}
      maxDistance={HEART_DISTANCE * 2.5 / framing}
      maxPolarAngle={Math.PI / 2 - 0.04}
      enablePan={false}
    />
  )
}
