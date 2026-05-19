import type { H3Event } from 'h3'

/**
 * Headers to remove before forwarding to target
 * These are typically added by Cloudflare or reverse proxies
 */
const HEADERS_TO_REMOVE = [
  // Cloudflare headers
  'cf-ray',
  'cf-visitor',
  'cf-connecting-ip',
  'cf-ipcountry',
  'cf-request-id',
  'cf-worker',
  'cf-cache-status',
  'cf-ew-via',
  'cf-warp-tag-id',
  'cdn-loop',
  // Proxy authentication
  'x-proxy-api-key',
  'authorization',
  // Other proxy headers we don't want to forward
  'forwarded',
  'via',
  'true-client-ip',
  'x-client-ip',
  'x-original-forwarded-for',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-port',
  'x-forwarded-proto',
  'x-forwarded-server',
  'x-real-ip',
  'x-request-id',
  'x-scheme',
  'x-original-uri',
  'x-original-host',
  'user-agent',
]

const ALLOWED_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])
const METHODS_WITH_BODY = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

const HOP_BY_HOP_HEADERS = [
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'proxy-connection',
  'host',
]

export default defineEventHandler(async (event: H3Event) => {
  const config = useRuntimeConfig()
  const method = event.method?.toUpperCase() || ''
  const requestStartedAt = Date.now()

  if (!ALLOWED_METHODS.has(method)) {
    throw createError({
      statusCode: 405,
      statusMessage: 'Method Not Allowed',
      message: 'Request method is not allowed by proxy policy',
    })
  }

  // Validate target base URL is configured
  const targetBaseUrl = config.targetBaseUrl
  if (!targetBaseUrl) {
    throw createError({
      statusCode: 500,
      statusMessage: 'Target base URL not configured',
      message: 'NITRO_TARGET_BASE_URL environment variable is not set',
    })
  }
  validateTargetBaseUrl(targetBaseUrl)

  const maxBodyBytes = parsePositiveInt(config.maxBodyBytes, 1048576)
  const contentLength = parsePositiveInt(getHeader(event, 'content-length'), 0)
  if (contentLength > maxBodyBytes) {
    throw createError({
      statusCode: 413,
      statusMessage: 'Payload Too Large',
      message: 'Request body exceeds configured limit',
    })
  }

  // Validate proxy API key if configured
  const proxyApiKey = config.proxyApiKey
  if (proxyApiKey) {
    const providedKey = getHeader(event, 'x-proxy-api-key') || ''
    if (!safeEqual(providedKey, proxyApiKey)) {
      throw createError({
        statusCode: 401,
        statusMessage: 'Unauthorized',
        message: 'Invalid or missing proxy API key',
      })
    }
  }

  // Build the target URL
  const targetUrl = buildTargetUrl(event, targetBaseUrl)
  const incomingHeaders = normalizeHeadersForLog(getRequestHeaders(event))
  const query = getQuery(event)
  const bodyText = await readRequestBodyText(event, method)
  const bodyForLog = formatBodyForLog(bodyText)
  const requestUrl = getRequestURL(event)

  console.log('Proxy request received:', {
    method,
    path: requestUrl.pathname,
    query,
    headers: incomingHeaders,
    body: bodyForLog,
    targetUrl,
  })

  // Prepare headers for the proxied request
  const headers = prepareHeaders(event)

  // Perform the proxy request
  try {
    const requestTimeoutMs = parsePositiveInt(config.requestTimeoutMs, 15000)
    const response = await fetch(targetUrl, {
      method,
      headers,
      ...(bodyText !== undefined ? { body: bodyText } : {}),
      redirect: 'manual',
      signal: createTimeoutSignal(requestTimeoutMs),
    })

    console.log('Proxy request completed:', {
      method,
      path: requestUrl.pathname,
      targetUrl,
      durationMs: Date.now() - requestStartedAt,
    })

    return createProxyResponse(response)
  } catch (error: unknown) {
    console.error('Proxy request failed:', {
      method,
      path: getRequestURL(event).pathname,
      query,
      headers: incomingHeaders,
      body: bodyForLog,
      targetUrl,
      durationMs: Date.now() - requestStartedAt,
      error: formatErrorForLog(error),
    })

    throw createError({
      statusCode: 502,
      statusMessage: 'Bad Gateway',
      message: 'Proxy request failed',
    })
  }
})

/**
 * Build the complete target URL from the incoming request
 */
function buildTargetUrl(event: H3Event, baseUrl: string): string {
  // Remove trailing slash from base URL
  const cleanBaseUrl = baseUrl.replace(/\/$/, '')

  // Get the path and query string from the original request
  const path = event.path || getRequestPath(event)

  // Combine base URL with path
  return `${cleanBaseUrl}${path}`
}

/**
 * Prepare headers for the proxied request
 * Removes Cloudflare/proxy headers and adds default headers
 */
function prepareHeaders(event: H3Event): Headers {
  const headers = new Headers()
  const incomingUserAgent = getHeader(event, 'user-agent')

  // Copy headers from the original request
  const originalHeaders = getRequestHeaders(event)

  for (const [key, value] of Object.entries(originalHeaders)) {
    const lowerKey = key.toLowerCase()

    // Skip headers that should be removed
    if (HEADERS_TO_REMOVE.includes(lowerKey) || HOP_BY_HOP_HEADERS.includes(lowerKey)) {
      continue
    }

    // Skip undefined/null values
    if (value === undefined || value === null) {
      continue
    }

    // Handle array values (convert to comma-separated)
    if (Array.isArray(value)) {
      headers.set(key, value.join(', '))
    } else {
      headers.set(key, String(value))
    }
  }

  if (incomingUserAgent && incomingUserAgent.trim()) {
    headers.set('user-agent', incomingUserAgent)
  }

  headers.set('accept-encoding', 'identity')

  return headers
}

function createProxyResponse(upstreamResponse: Response): Response {
  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers: sanitizeResponseHeaders(upstreamResponse.headers),
  })
}

function sanitizeResponseHeaders(upstreamHeaders: Headers): Headers {
  const headers = new Headers()
  const connectionTokens = parseConnectionTokens(upstreamHeaders.get('connection'))

  for (const [key, value] of upstreamHeaders.entries()) {
    const lowerKey = key.toLowerCase()
    if (HOP_BY_HOP_HEADERS.includes(lowerKey) || connectionTokens.has(lowerKey)) {
      continue
    }
    if (lowerKey === 'content-length') {
      continue
    }
    headers.set(key, value)
  }

  return headers
}

function parseConnectionTokens(connectionHeader: string | null): Set<string> {
  const tokens = new Set<string>()
  if (!connectionHeader) {
    return tokens
  }
  for (const token of connectionHeader.split(',')) {
    const normalized = token.trim().toLowerCase()
    if (normalized) {
      tokens.add(normalized)
    }
  }
  return tokens
}

/**
 * Get the request path including query string
 */
function getRequestPath(event: H3Event): string {
  const url = getRequestURL(event)
  return url.pathname + url.search
}

function normalizeHeadersForLog(
  headers: Record<string, string | string[] | undefined>,
): Record<string, string | string[]> {
  const normalized: Record<string, string | string[]> = {}
  for (const [key, value] of Object.entries(headers)) {
    if (value === undefined) {
      continue
    }
    normalized[key] = Array.isArray(value) ? value.map(v => String(v)) : String(value)
  }
  return normalized
}

async function readRequestBodyText(event: H3Event, method: string): Promise<string | undefined> {
  if (!METHODS_WITH_BODY.has(method)) {
    return undefined
  }
  const rawBody = await readRawBody(event)
  if (rawBody === undefined || rawBody === null) {
    return undefined
  }
  return String(rawBody)
}

function formatBodyForLog(bodyText: string | undefined): {
  sizeBytes: number
  content: string | null
} {
  if (!bodyText) {
    return {
      sizeBytes: 0,
      content: null,
    }
  }
  return {
    sizeBytes: new TextEncoder().encode(bodyText).length,
    content: bodyText,
  }
}

function safeEqual(provided: string, expected: string): boolean {
  if (provided.length !== expected.length) {
    return false
  }
  let result = 0
  for (let i = 0; i < provided.length; i++) {
    result |= provided.charCodeAt(i) ^ expected.charCodeAt(i)
  }
  return result === 0
}

function parsePositiveInt(value: unknown, fallback: number): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 0) {
    return fallback
  }
  return Math.floor(parsed)
}

function validateTargetBaseUrl(baseUrl: string): void {
  let parsed: URL
  try {
    parsed = new URL(baseUrl)
  } catch {
    throw createError({
      statusCode: 500,
      statusMessage: 'Target base URL not configured',
      message: 'NITRO_TARGET_BASE_URL must be a valid URL',
    })
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw createError({
      statusCode: 500,
      statusMessage: 'Target base URL not configured',
      message: 'NITRO_TARGET_BASE_URL must use http or https',
    })
  }
}

function createTimeoutSignal(timeoutMs: number): AbortSignal {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(timeoutMs)
  }
  const controller = new AbortController()
  setTimeout(() => controller.abort(), timeoutMs)
  return controller.signal
}

function formatErrorForLog(error: unknown): Record<string, unknown> {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack,
    }
  }
  return {
    value: error,
  }
}
