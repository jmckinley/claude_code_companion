/**
 * CORS Middleware
 *
 * Handle Cross-Origin Resource Sharing for browser clients
 */

import type { Env } from '../index';

const ALLOWED_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:3000',
  'https://app.claudecompanion.com',
  'https://claude-companion.pages.dev',
  'https://main.claude-companion.pages.dev',
];

function isOriginAllowed(origin: string | null): boolean {
  if (!origin) return false;
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  // Allow all *.pages.dev domains (Cloudflare Pages preview deployments)
  if (origin.match(/^https:\/\/[a-z0-9]+\.claude-companion\.pages\.dev$/)) return true;
  return false;
}

export function corsMiddleware(request: Request, env: Env): Response | null {
  const origin = request.headers.get('Origin');

  // Handle preflight requests
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': origin && isOriginAllowed(origin) ? origin : '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-User-Id',
        'Access-Control-Max-Age': '86400', // 24 hours
      },
    });
  }

  // Not a preflight request
  return null;
}

export function addCorsHeaders(response: Response, request: Request): Response {
  const origin = request.headers.get('Origin');
  const headers = new Headers(response.headers);

  headers.set(
    'Access-Control-Allow-Origin',
    origin && isOriginAllowed(origin) ? origin : '*'
  );
  headers.set('Access-Control-Allow-Credentials', 'true');

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
