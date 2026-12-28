// The out-in transition can still be showing the *previous* view when Vue
// Router calls scrollBehavior. Restoring against a skeleton clamps the offset.
const lists = new Set(['home', 'product-list', 'category', 'service', 'orders', 'care', 'collection', 'compare'])

export function createScrollBehavior() {
  let cancel
  return function scrollBehavior(to, from, saved) {
    cancel?.()
    if (!saved && to.path === from.path && to.query.page === from.query.page) return false
    if (!saved || !lists.has(to.name)) return saved || { top: 0 }
    const main = document.getElementById('main-content')
    if (!main) return saved

    return new Promise(resolve => {
      const input = new AbortController()
      let frame
      const observer = new MutationObserver(restore)
      const timer = setTimeout(() => finish(false), 15000)
      function finish(position) {
        clearTimeout(timer)
        observer.disconnect()
        cancelAnimationFrame(frame)
        input.abort()
        cancel = null
        resolve(position)
      }
      function restore() {
        const list = main.querySelector('[data-restore-list="' + to.name + '"]')
        if (!list || list.getAttribute('aria-busy') === 'true') return
        // Let container queries size the cards before measuring. Firefox
        // may apply the narrow layout one frame after inserting the grid.
        observer.disconnect()
        frame = requestAnimationFrame(() => {
          frame = requestAnimationFrame(() => {
            if (!main.contains(list) || list.getAttribute('aria-busy') === 'true') observe()
            else restoreFocus(list)
          })
        })
      }
      function restoreFocus(list) {
        // Return keyboard users to the detail link without moving the page a second time.
        const link = Array.from(list.querySelectorAll('a[href]')).find(a => a.hash === '#' + from.path)
        if (link) {
          const box = link.getBoundingClientRect()
          const y = box.top + window.scrollY - saved.top
          if (y + box.height >= 0 && y < window.innerHeight) link.focus({ preventScroll: true })
        }
        finish(saved)
      }
      cancel = () => finish(false)
      for (const type of ['pointerdown', 'touchstart', 'wheel', 'keydown', 'input']) {
        window.addEventListener(type, cancel, { capture: true, passive: true, signal: input.signal })
      }
      function observe() {
        observer.observe(main, { subtree: true, childList: true, attributeFilter: ['aria-busy'] })
        restore()
      }
      observe()
    })
  }
}
