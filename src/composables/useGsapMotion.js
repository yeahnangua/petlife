import { nextTick, onMounted, onUnmounted, watch } from 'vue'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

let pluginsRegistered = false

function registerPlugins() {
  if (pluginsRegistered) return
  gsap.registerPlugin(ScrollTrigger)
  pluginsRegistered = true
}

export function shouldSkipMotion(root) {
  return (
    !root ||
    import.meta.env.MODE === 'test' ||
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  )
}

export function createMotionContext(root, setup) {
  if (shouldSkipMotion(root)) return null

  registerPlugins()
  return gsap.context(() => setup({ gsap, ScrollTrigger }), root)
}

export function useGsapMotion(rootRef, setup, sources = []) {
  let context = null

  async function run(setupMotion = setup) {
    await nextTick()
    context?.revert()
    context = createMotionContext(rootRef.value, setupMotion)
    if (context) ScrollTrigger.refresh()
  }

  onMounted(run)
  sources.forEach((source) => watch(source, () => run(), { flush: 'post' }))
  onUnmounted(() => context?.revert())

  return { refresh: run }
}

export { gsap, ScrollTrigger }
