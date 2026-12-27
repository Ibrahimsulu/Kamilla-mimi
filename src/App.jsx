import { useEffect, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import words from './utils/languageData.json'
import { loadFonts } from './utils/fonts'
import { buildAtlas } from './utils/textAtlas'
import { buildFlower } from './utils/petalCoordinates'
import { HEART_WORDS } from './utils/gardenLayout'
import Experience from './components/Experience'

const soundLabels = {
  ready: 'Play with sound',
  starting: 'Starting sound…',
  playing: 'Mute sound',
  muted: 'Unmute sound',
  failed: 'Retry sound',
}

export default function App() {
  const [data, setData] = useState(null)
  const [playId, setPlayId] = useState(0)
  const [sound, setSound] = useState('ready')
  const audio = useRef(null)

  useEffect(() => {
    loadFonts().then((stacks) => {
      const extraInk = HEART_WORDS.filter(text => !words.some(word => word.text === text))
        .map(text => ({ lang: 'English', text, font: 'latin' }))
      const atlas = buildAtlas([...words, ...extraInk], stacks)
      const small = Math.min(window.innerWidth, window.innerHeight) < 700
      const t0 = performance.now()
      const flower = buildFlower(atlas.entries.slice(0, words.length), { density: small ? 0.6 : 1 })
      console.info(`[flower] ${flower.count} word instances · ${words.length} distinct words · ${(performance.now() - t0) | 0} ms`)
      setData({ atlas, flower })
    })
    const onKey = (e) => {
      if (e.key !== 'r' && e.key !== 'R') return
      if (audio.current?.currentTime > 0) audio.current.currentTime = 0
      setPlayId((n) => n + 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  async function toggleSound() {
    const track = audio.current
    if (!track.paused && !track.error) {
      track.muted = !track.muted
      setSound(track.muted ? 'muted' : 'playing')
      return
    }
    setSound('starting')
    try {
      // Resolve beside the page, including under a GitHub Pages repository path.
      // The first tap starts loading the movie and authorizes audible playback.
      if (!track.hasAttribute('src')) track.src = './sound.mov'
      else if (track.error) track.load()
      if (track.currentTime > 0) track.currentTime = 0
      track.muted = false
      await track.play()
      setPlayId((n) => n + 1)
      setSound('playing')
    } catch {
      setSound('failed')
    }
  }

  return (
    <>
      <Canvas
        dpr={[1, 2]}
        gl={{ antialias: false, powerPreference: 'high-performance' }}
        camera={{ fov: 38, near: 0.05, far: 6500, position: [3, 2, 4] }}
      >
        {data && <Experience atlas={data.atlas} flower={data.flower} playId={playId} />}
      </Canvas>
      <audio ref={audio} loop preload="none"
        onError={() => setSound('failed')}
        onPause={() => setSound(state => state === 'playing' || state === 'muted' ? 'ready' : state)}
      />
      {data && (
        <div className="sound-control">
          {sound === 'failed' && <span role="status">Couldn’t play sound.mov.</span>}
          <button type="button" onClick={toggleSound} disabled={sound === 'starting'}>
            {soundLabels[sound]}
          </button>
        </div>
      )}
    </>
  )
}
