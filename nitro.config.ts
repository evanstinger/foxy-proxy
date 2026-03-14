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
