import { gsap, reducedMotion } from './motion'

/**
 * Hand-off from the loading screen in index.html to the app.
 *
 * The HTML fills the pool to just below the wordmark on its own. Once the app is ready, the
 * water rises over the word and fills the screen, then the whole thing dissolves into the lava
 * background. `splashDone` resolves as that dissolve begins, so the hero can surface through it.
 */

let resolveDone: () => void = () => {}
export const splashDone = new Promise<void>((resolve) => {
  resolveDone = resolve
})

let resolveLava: () => void = () => {}
const lavaReady = new Promise<void>((resolve) => {
  resolveLava = resolve
})
/** Called by the background once its first frame is on screen (shader or CSS fallback). */
export const markLavaReady = () => resolveLava()

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, Math.max(0, ms)))
const nextFrames = () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))

/** Shortest time the pool stays up, counted from navigation start, so it is never a flash. */
const MIN_FIRST_VISIT_MS = 2200
const MIN_REPEAT_MS = 800
/** Longest, whatever is still loading. */
const MAX_MS = 4800

export async function dismissSplash(): Promise<void> {
  const el = document.getElementById('splash')
  if (!el) return resolveDone()

  const reduce = reducedMotion()
  let seen = false
  try {
    seen = sessionStorage.getItem('ow-splash') === '1'
    sessionStorage.setItem('ow-splash', '1')
  } catch {
    // storage blocked: treat as a first visit
  }

  // Fonts used by the first screen only start loading once React has rendered text.
  const fonts = nextFrames().then(() => document.fonts?.ready)
  const min = reduce ? 0 : seen ? MIN_REPEAT_MS : MIN_FIRST_VISIT_MS
  const now = performance.now()
  await Promise.race([Promise.all([fonts.catch(() => {}), lavaReady, wait(min - now)]), wait(MAX_MS - now)])

  el.style.pointerEvents = 'none'
  if (reduce) {
    gsap.to(el, { opacity: 0, duration: 0.5, ease: 'power1.out', onStart: resolveDone, onComplete: () => el.remove() })
    return
  }

  const water = el.querySelector<HTMLElement>('.sp-water')
  const wet = el.querySelector<HTMLElement>('.sp-wet')
  if (!water || !wet) {
    gsap.to(el, { opacity: 0, duration: 1, onStart: resolveDone, onComplete: () => el.remove() })
    return
  }

  // Take over from the CSS fill exactly where it is, so the water never jumps.
  const matrix = getComputedStyle(water).transform
  const level = { vh: matrix && matrix !== 'none' ? (new DOMMatrix(matrix).m42 / window.innerHeight) * 100 : 52 }
  const apply = () => {
    water.style.transform = `translateY(${level.vh}vh)`
    wet.style.transform = `translateY(${-level.vh}vh)`
  }
  water.style.animation = 'none'
  wet.style.animation = 'none'
  apply()

  const marks = el.querySelectorAll<HTMLElement>('.sp-layer')
  // their CSS entrance animation would otherwise keep overriding the fade below
  marks.forEach((mark) => (mark.style.animation = 'none'))
  const pace = seen ? 0.7 : 1 // quicker on a reload in the same session

  gsap
    .timeline({ onComplete: () => el.remove(), defaults: { ease: 'power2.inOut' } })
    // the pool floods: the surface sweeps up over the word and off the top of the screen
    .to(level, { vh: -10, duration: 1.7 * pace, onUpdate: apply })
    // the wordmark sinks away so it never ghosts over the headline
    .to(marks, { opacity: 0, y: 26, duration: 0.9 * pace, ease: 'power2.in' }, '-=0.45')
    // and the water becomes the ocean behind the page
    .to(el, { opacity: 0, duration: 1.3 * pace, onStart: resolveDone }, '-=0.3')
}
