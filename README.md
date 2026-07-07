# Foxy Proxy

An agnostic HTTP proxy built with [Nitro](https://nitro.build). Forward requests to a target API with static IP whitelisting support.

## Use Case

Perfect for serverless environments (Cloudflare Workers, Vercel Edge, etc.) that need to call 3rd party APIs requiring static IP whitelisting.

## Architecture

```
Cloudflare Workers → Cloudflare Tunnel → Foxy Proxy (Hetzner VPS) → Target API
```

## Features

- Catch-all proxy - forwards any path to target base URL
- Header cleaning - removes Cloudflare and proxy-specific headers
- Optional API key authentication for proxy access
- Health check endpoint
- Built with Nitro for universal deployment

## Quick Start

```bash
# Install dependencies
npm install

# Copy environment file
cp .env.example .env

# Edit .env with your target API
NITRO_TARGET_BASE_URL=https://api.payment-gateway.com

# Run dev server
npm run dev
```

## Configuration

### Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `NITRO_TARGET_BASE_URL` | Yes | Base URL of target API to proxy |
| `NITRO_PROXY_API_KEY` | No | If set, requires `x-proxy-api-key` header |
| `NITRO_REQUEST_TIMEOUT_MS` | No | Upstream request timeout (default: `15000`) |
| `NITRO_MAX_BODY_BYTES` | No | Max accepted body size (default: `1048576`) |
| `NITRO_ALLOWED_METHODS` | No | Comma-separated allowed methods. Empty default: `GET,POST,PUT,PATCH,DELETE` |
| `NITRO_ALLOWED_PATHS` | No | Comma-separated allowed request paths. Empty allows all paths |
| `NITRO_REQUIRE_HTTPS_TARGET` | No | Set `true` to reject non-HTTPS upstream targets |
| `NITRO_LOG_REQUEST_BODIES` | No | Set `true` to include request body content in logs. Default avoids payment payload logging |
| `NITRO_REDACTED_HEADERS` | No | Comma-separated headers to redact in logs. Empty keeps payment/auth-safe defaults |
| `NITRO_PRESET` | No | Deployment preset (default: `node-server`) |

### Presets

- `node-server` - Node.js server (default)
- `cloudflare-pages` - Cloudflare Pages
- `vercel-edge` - Vercel Edge
- `deno-server` - Deno
- `bun` - Bun runtime

## Usage

### Basic Request

```bash
# Proxy GET request
curl http://localhost:3000/api/v1/payments

# Proxy POST request with body
curl -X POST http://localhost:3000/api/v1/payments \
  -H "Content-Type: application/json" \
  -d '{"amount": 100}'
```

### With Authentication

If `NITRO_PROXY_API_KEY` is set:

```bash
curl http://localhost:3000/api/v1/payments \
  -H "x-proxy-api-key: your-secret-key"
```

## Headers

### Removed Headers

The following headers are automatically stripped before forwarding:

- Cloudflare: `cf-ray`, `cf-visitor`, `cf-connecting-ip`, `cf-ipcountry`, `cf-request-id`, `cf-worker`, `cf-cache-status`
- Proxy auth: `x-proxy-api-key`, `authorization`
- Forwarded: `x-forwarded-for`, `x-forwarded-host`, `x-forwarded-proto`, `x-real-ip`

### Forwarding Behavior

- Only application-level headers required for the upstream request are forwarded
- Client/proxy lineage headers such as `x-forwarded-for`, `x-real-ip`, `forwarded`, `via`, and Cloudflare-specific IP headers are stripped
- The upstream request is sent as a fresh server-to-server fetch from the Nitro host
- Payment/auth headers such as `x-api-key`, `x-api-signature`, `x-api-nonce`, and `x-proxy-api-key` are redacted in logs by default
- Request body content is not logged unless `NITRO_LOG_REQUEST_BODIES=true`

### Payment Provider Hardening Example

```bash
NITRO_TARGET_BASE_URL=https://payment.tarspay.pro
NITRO_PROXY_API_KEY=<secret>
NITRO_ALLOWED_METHODS=POST
NITRO_ALLOWED_PATHS=/api/pay/unifiedOrder,/api/payInInfo,/api/balanceInfo
NITRO_REQUIRE_HTTPS_TARGET=true
NITRO_LOG_REQUEST_BODIES=false
NITRO_MAX_BODY_BYTES=65536
```

## Health Check

```bash
curl http://localhost:3000/health
```

Response:
```json
{
  "status": "healthy",
  "timestamp": "2026-03-14T..."
}
```

## Deployment

### Coolify + Cloudflare Tunnel

1. Set up Hetzner VPS with Tailscale
2. Install Coolify
3. Configure cloudflared tunnel
4. Deploy Foxy Proxy as a service

```yaml
# docker-compose.yml (for Coolify)
services:
  foxy-proxy:
    build: .
    environment:
      - NITRO_TARGET_BASE_URL=${NITRO_TARGET_BASE_URL}
      - NITRO_PROXY_API_KEY=${NITRO_PROXY_API_KEY}
    ports:
      - "3000:3000"
```

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start dev server |
| `npm run build` | Build for production |
| `npm run preview` | Preview production build |

## License

MIT
