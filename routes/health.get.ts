/**
 * Health check endpoint
 * Useful for monitoring and load balancers
 */
export default defineEventHandler(() => {
  return {
    status: 'healthy',
    timestamp: new Date().toISOString(),
  }
})
