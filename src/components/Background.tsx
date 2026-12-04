import { useEffect, useRef, useState } from 'react'
import { createLava } from '../lib/lava'
import { gsap, reducedMotion, useGSAP } from '../lib/motion'
import { markLavaReady } from '../lib/splash'

/** Frames per second for the shader. The motion is slow enough that 30 looks the same as 60. */
const FPS = 30
/** How fast the lava folds. 1 is the shader's natural pace; lower is calmer. */
const SPEED = 0.65

/**
 * Blue and purple lava, slowly folding into itself behind the page.
 *
 * WebGL draws it where available. Where it is not (or the GPU drops the context), the same
 * colours come from blurred CSS blobs that drift, stretch and turn on long GSAP loops.
 * With reduced motion turned on, one still frame is drawn and nothing moves.
 */
export function Background() {
  const ref = useRef<HTMLDivElement>(null)
  const [mode, setMode] = useState<'gl' | 'css'>('gl')

  useEffect(() => {
    if (mode !== 'gl' || !ref.current) return
    const canvas = document.createElement('canvas')
    canvas.className = 'bg-lava'
    ref.current.prepend(canvas)

    const lava = createLava(canvas)
    if (!lava) {
      canvas.remove()
      setMode('css')
      return
    }

    const onLost = (e: Event) => {
      e.preventDefault()
      setMode('css')
    }
    canvas.addEventListener('webglcontextlost', onLost)

    // A different stretch of lava on every visit.
    const state = { time: 120 + Math.random() * 600, scroll: window.scrollY / window.innerHeight }
    const still = reducedMotion()
    lava.render(state.time, state.scroll)
    markLavaReady()
    gsap.fromTo(canvas, { opacity: 0 }, { opacity: 1, duration: 2.6, ease: 'power2.out' })

    const onResize = () => {
      lava.resize()
      lava.render(state.time, state.scroll)
    }
    window.addEventListener('resize', onResize)

    // Scrolling eases the field along a little, never in step with the page.
    const scrollTo = gsap.quickTo(state, 'scroll', { duration: 2.4, ease: 'power3.out' })
    const onScroll = () => scrollTo(window.scrollY / window.innerHeight)
    if (!still) window.addEventListener('scroll', onScroll, { passive: true })

    let sinceDraw = 0
    const tick = (_time: number, deltaMs: number) => {
      // Clamp so coming back to a background tab does not jump the field ahead.
      const dt = Math.min(deltaMs, 100) / 1000
      state.time += dt * SPEED
      sinceDraw += dt
      if (sinceDraw < 1 / FPS) return
      sinceDraw = 0
      lava.render(state.time, state.scroll)
    }
    if (!still) gsap.ticker.add(tick)

    return () => {
      gsap.ticker.remove(tick)
      gsap.killTweensOf(state)
      gsap.killTweensOf(canvas)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('scroll', onScroll)
      canvas.removeEventListener('webglcontextlost', onLost)
      lava.destroy()
      canvas.remove()
    }
  }, [mode])

  // Fallback: soft blobs that wander, stretch and turn, each on its own slow loop.
  useGSAP(
    () => {
      if (mode !== 'css') return
      markLavaReady()
      const blobs = gsap.utils.toArray<HTMLElement>('.bg-blob')
      gsap.fromTo(blobs, { opacity: 0 }, { opacity: 1, duration: 2.6, stagger: 0.3, ease: 'power2.out' })
      if (reducedMotion()) return
      blobs.forEach((blob, i) => {
        const drift = () =>
          gsap.to(blob, {
            xPercent: gsap.utils.random(-28, 28),
            yPercent: gsap.utils.random(-24, 24),
            scaleX: gsap.utils.random(0.75, 1.35),
            scaleY: gsap.utils.random(0.75, 1.35),
            rotation: gsap.utils.random(-40, 40),
            duration: gsap.utils.random(22, 34),
            ease: 'sine.inOut',
            onComplete: drift,
          })
        gsap.delayedCall(i * 1.7, drift)
      })
    },
    { scope: ref, dependencies: [mode] },
  )

  return (
    <div className="bg" ref={ref} aria-hidden>
      {mode === 'css' && (
        <>
          <div className="bg-blob b1" />
          <div className="bg-blob b2" />
          <div className="bg-blob b3" />
          <div className="bg-blob b4" />
          <div className="bg-blob b5" />
        </>
      )}
      <div className="bg-grain" />
      <div className="bg-vignette" />
    </div>
  )
}
