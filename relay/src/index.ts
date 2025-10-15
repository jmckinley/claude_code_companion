/**
 * Claude Code Companion Relay - Main Worker Entry Point
 *
 * Cloudflare Worker that handles:
 * - HTTP API requests (auth, sessions, uploads)
 * - WebSocket connections (routing to Durable Objects)
 * - Webhooks (Stripe, external integrations)
 */

import { handleAuth } from './handlers/auth';
import { handleSessions } from './handlers/sessions';
import { handleDevices } from './handlers/devices';
import { handleUpload } from './handlers/upload';
import { handleWebhooks } from './handlers/webhooks';
import { handleBilling } from './handlers/billing';
import { authMiddleware } from './middleware/auth';
import { corsMiddleware, addCorsHeaders } from './middleware/cors';
import { rateLimitMiddleware } from './middleware/ratelimit';

export { SessionDurableObject } from './durable-objects/Session';
export { AnalyticsDurableObject } from './durable-objects/Analytics';
export { DeviceDurableObject } from './durable-objects/Device';

export interface Env {
  // Durable Objects
  SESSION: DurableObjectNamespace;
  ANALYTICS: DurableObjectNamespace;
  DEVICE: DurableObjectNamespace;

  // D1 Database
  DB: D1Database;

  // R2 Storage
  RECORDINGS: R2Bucket;
  UPLOADS: R2Bucket;

  // Queue
  ANALYTICS_QUEUE: Queue;

  // Secrets
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  STRIPE_SECRET_KEY: string;
  STRIPE_WEBHOOK_SECRET: string;
  JWT_SECRET: string;
  VAPID_PUBLIC_KEY: string;
  VAPID_PRIVATE_KEY: string;
  VAPID_SUBJECT: string;
  ANTHROPIC_API_KEY: string;

  // Environment
  ENVIRONMENT: string;
  APP_URL: string;
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext
  ): Promise<Response> {
    const url = new URL(request.url);

    // Health check
    if (url.pathname === '/health') {
      return new Response('OK', { status: 200 });
    }

    // Apply CORS middleware
    const corsResponse = corsMiddleware(request, env);
    if (corsResponse) return corsResponse;

    // WebSocket upgrade for session connections
    if (url.pathname === '/ws' && request.headers.get('Upgrade') === 'websocket') {
      return handleWebSocket(request, env);
    }

    // Public routes (no auth required)
    if (url.pathname.startsWith('/api/auth')) {
      const response = await handleAuth(request, env, ctx);
      return addCorsHeaders(response, request);
    }

    if (url.pathname.startsWith('/webhooks')) {
      return handleWebhooks(request, env, ctx);
    }

    // Protected routes (auth required)
    const authResult = await authMiddleware(request, env);
    if (authResult instanceof Response) {
      return addCorsHeaders(authResult, request); // Auth failed, return error with CORS
    }

    // Apply rate limiting
    const rateLimitResponse = await rateLimitMiddleware(request, env, authResult);
    if (rateLimitResponse) return addCorsHeaders(rateLimitResponse, request);

    // Attach user info to request for downstream handlers
    const enrichedRequest = new Request(request, {
      headers: {
        ...Object.fromEntries(request.headers),
        'x-user-id': authResult.userId,
        'x-user-email': authResult.email,
        'x-user-tier': authResult.tier,
      },
    });

    // Route to handlers
    if (url.pathname.startsWith('/api/sessions')) {
      const response = await handleSessions(enrichedRequest, env, ctx);
      return addCorsHeaders(response, request);
    }

    if (url.pathname.startsWith('/api/devices')) {
      const response = await handleDevices(enrichedRequest, env, ctx);
      return addCorsHeaders(response, request);
    }

    if (url.pathname.startsWith('/api/upload')) {
      const response = await handleUpload(enrichedRequest, env, ctx);
      return addCorsHeaders(response, request);
    }

    if (url.pathname.startsWith('/api/billing')) {
      const response = await handleBilling(enrichedRequest, env, ctx);
      return addCorsHeaders(response, request);
    }

    // 404
    return addCorsHeaders(new Response('Not Found', { status: 404 }), request);
  },
};

/**
 * Handle WebSocket connection upgrade
 * Routes connection to appropriate Durable Object
 */
async function handleWebSocket(
  request: Request,
  env: Env
): Promise<Response> {
  const url = new URL(request.url);
  const sessionId = url.searchParams.get('sessionId');
  const deviceId = url.searchParams.get('deviceId');
  const token = url.searchParams.get('token');

  console.log('[WebSocket] Connection request:', { sessionId, deviceId, hasToken: !!token });

  // Device connection (companion daemon control channel)
  if (deviceId && !sessionId) {
    console.log('[WebSocket] Routing to Device DO for deviceId:', deviceId);
    const id = env.DEVICE.idFromName(`device-${deviceId}`);
    const stub = env.DEVICE.get(id);
    return stub.fetch(request);
  }

  // Session connection (browser or companion per-session)
  if (sessionId) {
    console.log('[WebSocket] Routing to Session DO for sessionId:', sessionId);
    const id = env.SESSION.idFromName(`session-${sessionId}`);
    const stub = env.SESSION.get(id);
    return stub.fetch(request);
  }

  console.log('[WebSocket] Missing both sessionId and deviceId');
  return new Response('Missing sessionId or deviceId', { status: 400 });
}
