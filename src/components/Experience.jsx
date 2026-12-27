import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing'
import * as THREE from 'three'
import TypographyFlower from './TypographyFlower'
import ReflectiveFloor from './ReflectiveFloor'
import ParticleSystem from './ParticleSystem'
import CameraController from './CameraController'
import { createGrowthTimeline, DURATION, PULSE_AT } from '../animations/growthTimeline'
import { STEM } from '../utils/petalCoordinates'
import { heartbeat } from '../utils/gardenLayout'

function Lighting() {
  // lights for the glossy floor; the sentences carry their own pink key / champagne rim in-shader
  return (
    <>
      <ambientLight intensity={1} color="#ffe6ee" />
      <pointLight position={[3, 8, 5]} intensity={40} distance={30} color="#ffb3c8" />
      <spotLight position={[-6, 10, -4]} angle={0.5} penumbra={1} intensity={60} color="#ffe2b8" />
    </>
  )
}

export default function Experience({ atlas, flower, playId }) {
  const [free, setFree] = useState(false)
  const timeline = useRef(null)
  const handOff = useRef(false)
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 }, uGrow: { value: 0 }, uAssemble: { value: 0 }, uBudScale: { value: 0.16 },
      uBloom: { value: 0 }, uLeaf: { value: 0 }, uLeafOpen: { value: 0 }, uSway: { value: 0 }, uDust: { value: 0 }, uGarden: { value: 0 },
      uMorph: { value: 0 }, uHeartTime: { value: 0 }, uBeat: { value: 0 }, uHaze: { value: new THREE.Color('#2b3b5b') },
      uB0: { value: STEM.P0 }, uB1: { value: STEM.P1 }, uB2: { value: STEM.P2 }, uB3: { value: STEM.P3 },
      uHeadBase: { value: flower.headBase },
    }),
    [flower]
  )
  const cam = useMemo(() => ({}), [])

  useLayoutEffect(() => {
    setFree(false)
    handOff.current = false
    uniforms.uTime.value = 0
    uniforms.uHeartTime.value = 0
    uniforms.uBeat.value = 0
    const tl = createGrowthTimeline(uniforms, cam, { onComplete: () => { handOff.current = true } })
    timeline.current = tl
    // dev helpers: ?seek=12 jumps into the growth, &pause freezes it there
    const q = new URLSearchParams(window.location.search)
    const seek = Number(q.get('seek'))
    if (Number.isFinite(seek) && seek > 0 && playId === 0) {
      tl.seek(seek)
      if (q.has('pause')) tl.pause()
      uniforms.uTime.value = seek
      uniforms.uHeartTime.value = Math.max(0, seek - PULSE_AT)
      if (seek >= DURATION && !tl.paused()) handOff.current = true
    }
    return () => { tl.kill(); timeline.current = null }
  }, [uniforms, cam, playId])

  useFrame(({ scene }, dt) => {
    if (handOff.current) { handOff.current = false; setFree(true) }
    const tl = timeline.current
    if (tl && !tl.paused()) {
      uniforms.uTime.value += Math.min(dt, 0.05)
      const elapsed = Math.max(0, tl.time() - PULSE_AT)
      uniforms.uHeartTime.value = uniforms.uMorph.value === 1
        ? Math.max(elapsed, uniforms.uHeartTime.value + dt) : elapsed
    }
    uniforms.uBeat.value = heartbeat(uniforms.uHeartTime.value) * THREE.MathUtils.smoothstep(uniforms.uMorph.value, 0.70, 0.985)
    scene.fog.density = THREE.MathUtils.lerp(0.03, 0.0015, uniforms.uGarden.value)
  })

  return (
    <>
      <color attach="background" args={['#070b18']} />
      <fogExp2 attach="fog" args={['#070b18', 0.03]} />
      <Lighting />
      <TypographyFlower atlas={atlas} flower={flower} uniforms={uniforms} />
      <ParticleSystem uniforms={uniforms} />
      <ReflectiveFloor />
      <CameraController key={playId} cam={cam} uniforms={uniforms} free={free} />
      <EffectComposer multisampling={4}>
        <Bloom mipmapBlur luminanceThreshold={0.86} luminanceSmoothing={0.2} intensity={0.35} radius={0.6} />
        <Vignette eskil={false} offset={0.3} darkness={0.6} />
      </EffectComposer>
    </>
  )
}
