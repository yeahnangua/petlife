import { onBeforeUnmount, ref, toValue, watch } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'

// A page can be left through its own buttons, the browser history or a shared
// header link. Only attach beforeunload while unsaved work actually exists.
export function useDraftGuard(dirty, saving) {
  const asking = ref(false)
  let finish
  function decide(leave) {
    asking.value = false
    finish?.(leave)
    finish = null
  }
  function confirmLeave() {
    if (toValue(saving) || asking.value) return false
    if (!toValue(dirty)) return true
    asking.value = true
    return new Promise(resolve => { finish = resolve })
  }
  function guard(event) {
    event.preventDefault()
    event.returnValue = ''
  }
  onBeforeRouteLeave(to => ['login', 'reconnect'].includes(to.name) || confirmLeave())
  watch(() => toValue(dirty) || toValue(saving), active => {
    if (active) window.addEventListener('beforeunload', guard)
    else window.removeEventListener('beforeunload', guard)
  }, { immediate: true })
  onBeforeUnmount(() => {
    window.removeEventListener('beforeunload', guard)
    decide(false)
  })
  return { asking, decide, confirmLeave }
}
