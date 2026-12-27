# The language of love — a cinematic 3D typographic flower

Original work by **Arpita Tech AI**. This copy is maintained by **Hamza Ghaffar** ([github.com/hamzaghaffar029](https://github.com/hamzaghaffar029)).

A peony-rose drawn entirely with the words **i**, **love**, **you**, **Kamilla**, and **mimi**.
The words gather under a starry night sky. They form a tiny closed bud, which rises on a growing stem and opens layer by layer into a full bloom above a glossy black mirror. The camera holds on the reflection, then takes eight seconds to pull back over a garden of roses, lavender, daisies, and ornamental grasses. Cypresses line a winding gravel walk. The garden stays in view for four seconds before the flower beds rise into the chambers and vessels of a beating anatomical human heart. Tiny lowercase **kamilla** and **mimi** droplets seep from its surface and fall away.

Every petal, sepal, leaf, the stem and the spiral centre of the close-up rose are made of words. The distant roses share twelve views of that same open rose, including views from below for the mirror. The heart itself is built from fine, closely spaced lines of lowercase **kamilla**, **mimi**, and **i love you**. The lines curve around the chambers and follow the vessels as the heart beats.

## Run

Open [love-flower-standalone.html](./love-flower-standalone.html) directly in your browser. To run the source with Node.js, use the commands below.

```bash
npm start              # installs, then starts Vite and opens the browser
npm run dev            # dev server only
npm run build:single   # one self-contained HTML file in dist-single/
```

Put `sound.mov` beside the HTML page, including when uploading `index.html` to GitHub Pages. Tap **Play with sound** to start the flower and the movie's audio together. The soundtrack loops. **Mute sound** and **Unmute sound** change the volume while it plays. Once the heart forms you can drag to orbit and scroll to zoom. Press **R** to replay the flower and rewind the soundtrack.
Dev-only URL helpers: `?seek=18&pause` freezes a moment, and `&view=radius,azimuth,elevation,targetY` sets the camera.

## Structure

```
src/
  App.jsx                         fonts -> atlas -> flower guides -> <Experience>
  components/
    Experience.jsx                scene, lights, fog, post-processing, master timeline
    TypographyFlower.jsx          all sentences: one instanced geometry, 2 draw calls
    RoseGarden.jsx                renders the rose field and moves its flowers into the heart
    gardenBackdrop.js             starry night sky, rows of distant blossoms, and ground
    meadowAtlas.js                draws variations of the companion flowers, grasses and cypresses
    anatomicalHeart.js            renders the beating letters and their depth
    heartDrips.js                 tiny falling names sampled across the heart surface
    ReflectiveFloor.jsx           real planar reflection (drei MeshReflectorMaterial) + contact shadows
    ParticleSystem.jsx            fine floating light motes
    CameraController.jsx          scripted cinematography, then OrbitControls
  animations/growthTimeline.js    the GSAP timeline for the bloom, reflection, and garden reveal
  shaders/wordShaders.js          flight, assembly, unfolding, bending, growth, sway, lighting
  utils/
    languageData.json             the five words used to draw the flower
    gardenLayout.js               planting beds, garden paths, flower destinations and pulse timing
    heartAnatomy.js               ventricular body, atria, great vessels and branching coronary vessels
    heartLettering.js             fits complete phrases along the chamber walls and vessels
    petalCoordinates.js           invisible guides: stem, leaves, sepals, 72 phyllotaxis petals, spiral centre
    typographyPlacement.js        lays sentences end-to-end along guide lines, packs GPU attributes
    textAtlas.js / fonts.js       shaped multilingual glyph atlas from subsetted Noto fonts
tools/build_fonts.py              re-subsets fonts after editing languageData.json
```

### Timeline

| s | What happens |
|---|---|
| 0–5 | A tiny closed bud of sentences appears on a short stem |
| 5–10 | The bud grows and rises, sepals and leaves form, the camera follows |
| 10–16 | Outer petals unfold one at a time |
| 16–23 | Inner petals assemble and bloom, and the spiral centre closes in |
| 23–27 | Full bloom settles and starts a gentle sway |
| 27–30 | The camera frames the flower and its reflection in the mirror |
| 30–31.25 | The camera holds on the reflection |
| 31.25–39.25 | The camera glides back to a low view across the planted garden |
| 39.25–43.25 | The camera drifts across the garden at sunset |
| 43.25–51.75 | The beds fold inward as curved lines of lettering form the beating heart and its vessels |
| 51.75 onward | Tiny names continue to leak across the beating heart. Drag to orbit or press **R** to replay |

### Why not troika-three-text for the sentences
troika doesn't apply full OpenType shaping to Indic and Southeast Asian scripts, so Hindi, Bengali, Tamil, Telugu, Khmer, Burmese and others would render incorrectly. Each sentence is shaped once by the browser into a texture atlas. It is then drawn as a real 3D quad, bent onto its guide surface, which keeps every script correct and the whole flower to two draw calls.

## Tuning
- Petal count, shape and opening: the `NP` loop in `petalCoordinates.js` (`phi` / `bend` are bud→bloom angles)
- Density: `buildFlower(..., { density })` in `App.jsx` (phones use 0.6 automatically)
- Timing and camera: `growthTimeline.js`
- Mirror: `ReflectiveFloor.jsx` (`mixStrength`, `blur`, `mixBlur`)
