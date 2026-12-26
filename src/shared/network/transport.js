// Cover both the connection and body read. Never replay writes automatically.
export async function fetchJson(path, init, networkMessage, timeoutMs) {
  const read = !init.method || init.method === 'GET'
  const timeout = timeoutMs ?? (read ? 15000 : 90000)
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (init.signal?.aborted) abort()
  else init.signal?.addEventListener('abort', abort, { once: true })
  let expired = false
  const timer = setTimeout(() => {
    expired = true
    abort()
  }, timeout)
  try {
    const response = await fetch(path, { ...init, signal: controller.signal })
    let payload = null
    try {
      payload = await response.json()
    } catch (error) {
      if (error?.name === 'AbortError' || controller.signal.aborted) throw error
    }
    return { response, payload }
  } catch (error) {
    if (expired) {
      throw new Error(read ? '加载超时，请稍后重试' : '暂未收到提交结果，请先核对最新记录，避免重复操作')
    }
    if (error?.name === 'AbortError' || init.signal?.aborted) throw error
    throw new Error(networkMessage)
  } finally {
    clearTimeout(timer)
    init.signal?.removeEventListener('abort', abort)
  }
}

// Never leave old account details or a write form mounted after switching
// accounts in another tab. No storage values are added to URLs.
export function watchAccount(key, current, read) {
  const check = () => {
    const before = current()
    const after = read()
    if (before === after) return
    // Recreate the app so no detached callbacks can populate the new session.
    const destination = after ? '#/' : '#/login'
    if (location.hash !== destination) history.replaceState(null, '', location.pathname + destination)
    location.reload()
  }
  window.addEventListener('storage', event => {
    if (event.storageArea === window.localStorage && (event.key === key || event.key === null)) check()
  })
  window.addEventListener('pageshow', event => {
    if (event.persisted) check()
  })
}
