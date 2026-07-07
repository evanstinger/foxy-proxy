import { defineNitroConfig } from 'nitropack/config'

export default defineNitroConfig({
  compatibilityDate: '2026-03-14',

  runtimeConfig: {
    // Automatically maps from NITRO_TARGET_BASE_URL
    targetBaseUrl: '',
    // Automatically maps from NITRO_PROXY_API_KEY
    proxyApiKey: '',
    // Automatically maps from NITRO_REQUEST_TIMEOUT_MS
    requestTimeoutMs: 15000,
    // Automatically maps from NITRO_MAX_BODY_BYTES
    maxBodyBytes: 1048576,
    // Automatically maps from NITRO_ALLOWED_METHODS, comma-separated. Empty keeps default GET,POST,PUT,PATCH,DELETE.
    allowedMethods: '',
    // Automatically maps from NITRO_ALLOWED_PATHS, comma-separated. Empty allows every path.
    allowedPaths: '',
    // Automatically maps from NITRO_REDACTED_HEADERS, comma-separated. Empty keeps payment-safe defaults.
    redactedHeaders: '',
    // Automatically maps from NITRO_LOG_REQUEST_BODIES. Disabled by default to avoid logging payment payloads.
    logRequestBodies: false,
    // Automatically maps from NITRO_REQUIRE_HTTPS_TARGET. Disabled by default for backwards compatibility.
    requireHttpsTarget: false,
  },

  routeRules: {
    '/**': {
      cors: false,
    },
  },

  experimental: {
    asyncContext: true,
  },
})
