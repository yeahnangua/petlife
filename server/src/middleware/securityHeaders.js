// Small, dependency-free baseline for the API and the static storefront.
// CSP stays application-specific because the visual search and upload flows
// may be hosted behind different asset origins in deployment.
export function securityHeaders(_req, res, next) {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()'
  })
  next()
}
