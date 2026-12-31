import { watch } from 'vue'
import { gsap } from 'gsap'

export function createMotionContext(root, setup) {
  if (!root || import.meta.env.MODE === 'test' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return null
  }
  return gsap.context(() => setup({ gsap, root }), root)
}

export function useGsapMotion(rootRef, setup, sources = []) {
  // Template refs become available after rendering, including delayed v-if content.
  watch([rootRef, ...sources], ([root], _, cleanup) => {
    const context = createMotionContext(root, setup)
    if (!context) return
    const preference = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const revert = () => context.revert()
    preference?.addEventListener?.('change', revert, { once: true })
    cleanup(() => {
      preference?.removeEventListener?.('change', revert)
      revert()
    })
  }, { flush: 'post' })
}

export function useListMotion(rootRef, { heading, controls, results, items }) {
  let intro
  useGsapMotion(rootRef, ({ gsap }) => {
    intro = gsap.timeline({ defaults: { duration: 0.22, ease: 'power2.out', clearProps: 'transform,opacity' } })
      .from(heading, { y: 6, opacity: 0.72 })
      .from(controls, { y: 5, opacity: 0.76 }, 0.055)
  })

  // Late data and subsequent filters only animate the result region, without a second intro.
  useGsapMotion(rootRef, ({ gsap, root }) => {
    const list = root.querySelector(results)
    if (!list || !items()?.length) return
    gsap.from(list, {
      delay: Math.max(0, 0.11 - (intro?.time() ?? 0.11)),
      y: 4,
      opacity: 0.78,
      duration: 0.2,
      ease: 'power2.out',
      clearProps: 'transform,opacity'
    })
  }, [items])
}
