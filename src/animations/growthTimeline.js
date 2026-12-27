import gsap from 'gsap'
import { GARDEN_AZIMUTH, GARDEN_DISTANCE, GARDEN_ELEVATION, HEART_DISTANCE } from '../utils/gardenLayout'

/**
 * One master timeline drives the flower, its reflection shot and the garden reveal.
 *
 *  0–5   a tiny closed bud of sentences appears on a short stem
 *  5–10  the bud grows, the stem rises, sentences keep arriving, sepals and leaves form
 *  10–16 outer petals unfold one by one
 *  16–23 inner petals assemble and bloom; the spiral centre forms
 *  23–27 full bloom settles
 *  27–30 frame the flower and its mirror reflection
 *  30–31.25 hold the reflection, then glide back through the planted garden
 *  39.25–43.25 take in the garden before its beds fold up into the heart
 */
const RUSH_START = 31.25
const FIELD_AT = RUSH_START + 8
export const MORPH_AT = FIELD_AT + 4
export const DURATION = MORPH_AT + 8.5
export const PULSE_AT = MORPH_AT + 5.95

export function createGrowthTimeline(u, cam, { onComplete } = {}) {
  const set = {
    uGrow: 0.06, uAssemble: 0, uBudScale: 0.16, uBloom: 0, uLeaf: 0, uLeafOpen: 0, uSway: 0, uDust: 0, uGarden: 0, uMorph: 0,
  }
  for (const [k, v] of Object.entries(set)) u[k].value = v
  Object.assign(cam, { radius: 4.2, az: 32, el: 13, follow: 1, ty: 1.2 })

  const tl = gsap.timeline({ defaults: { lazy: false }, onComplete })
  tl.to(u.uDust, { value: 1, duration: 4, ease: 'sine.out' }, 0)
    .to(u.uAssemble, { value: 1, duration: 22, ease: 'none' }, 0.4)
    .to(u.uBudScale, { value: 1, duration: 10, ease: 'power1.inOut' }, 0.4)
    .to(u.uGrow, { value: 1, duration: 13.5, ease: 'sine.inOut' }, 1.0)
    .to(u.uLeaf, { value: 1, duration: 8.5, ease: 'sine.inOut' }, 4.5)
    .to(u.uLeafOpen, { value: 1, duration: 7.5, ease: 'sine.inOut' }, 8.5)
    .to(u.uBloom, { value: 1, duration: 13, ease: 'sine.inOut' }, 10)
    .to(u.uSway, { value: 1, duration: 4, ease: 'sine.inOut' }, 22)
    // camera: three-quarter on the bud, follow the growth, circle the bloom, then reveal
    .to(cam, { radius: 7.2, az: 68, el: 14, duration: 10, ease: 'sine.inOut' }, 0)
    .to(cam, { radius: 9.2, az: 112, el: 19, duration: 6, ease: 'sine.inOut' }, 10)
    .to(cam, { radius: 10.5, az: 162, el: 30, follow: 0.6, ty: 5.6, duration: 7, ease: 'sine.inOut' }, 16)
    .to(cam, { radius: 23, az: 206, el: 6, follow: 0, ty: 1.4, duration: 4, ease: 'sine.inOut' }, 23)
    .to(cam, { radius: 27, az: 236, el: 5, ty: 0.35, duration: 3, ease: 'sine.inOut' }, 27)
    .to(u.uGarden, { value: 1, duration: 6.1, ease: 'sine.inOut' }, RUSH_START)
    .to(cam, { radius: GARDEN_DISTANCE, el: GARDEN_ELEVATION, ty: 1.6, duration: FIELD_AT - RUSH_START, ease: 'sine.inOut' }, RUSH_START)
    .to(cam, { az: GARDEN_AZIMUTH, duration: MORPH_AT - RUSH_START, ease: 'sine.inOut' }, RUSH_START)
    .to(u.uMorph, { value: 1, duration: DURATION - MORPH_AT, ease: 'none' }, MORPH_AT)
    .to(cam, { radius: HEART_DISTANCE, duration: DURATION - MORPH_AT, ease: 'sine.inOut' }, MORPH_AT)
    .to(cam, { ty: 63, duration: 7.05, ease: 'sine.inOut' }, MORPH_AT)
    .to(cam, { el: 17, duration: 4.15, ease: 'sine.inOut' }, MORPH_AT)
    .to(cam, { el: 4.5, duration: DURATION - MORPH_AT - 4.15, ease: 'sine.inOut' }, MORPH_AT + 4.15)
  return tl
}
