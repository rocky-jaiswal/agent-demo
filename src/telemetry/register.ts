// Loaded with `node --import ./dist/telemetry/register.js ...` - BEFORE any app code.
//
// In ESM, `import` statements cannot be monkey-patched after the fact, so we register
// the import-in-the-middle loader hook first. Only then is the SDK started (dynamic
// import keeps the order explicit), and only then does the app load pg / ioredis / express.
import { register } from 'node:module'

register('@opentelemetry/instrumentation/hook.mjs', import.meta.url)

// Use the stable HTTP semantic conventions (http.server.request.duration in seconds,
// http.request.method, http.response.status_code ...) instead of the legacy ones
// (http.server.duration in ms, http.method, http.status_code), which are still the default.
process.env.OTEL_SEMCONV_STABILITY_OPT_IN ??= 'http'

await import('./sdk.js')
