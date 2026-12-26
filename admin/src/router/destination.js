// A chunk can fail between a successful login and the first page render.
// Keep the same destination on an explicit reload, including queue filters.
export function loginDestination(router, redirect) {
  if (typeof redirect !== 'string' || !/^\/(?![\\/])/.test(redirect)) return '/'
  const destination = router.resolve(redirect)
  return destination.matched.length && destination.name !== 'login' ? destination.fullPath : '/'
}
