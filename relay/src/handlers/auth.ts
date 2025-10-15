/**
 * Auth Handler
 *
 * Handle device pairing and authentication flows
 */

import type { Env } from '../index';
import { createClient } from '@supabase/supabase-js';

/**
 * Generate a 6-digit pairing code
 */
function generatePairingCode(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

/**
 * Handle auth-related requests
 */
export async function handleAuth(
  request: Request,
  env: Env,
  ctx: ExecutionContext
): Promise<Response> {
  const url = new URL(request.url);

  // POST /api/auth/pair/request - Request a pairing code
  if (url.pathname === '/api/auth/pair/request' && request.method === 'POST') {
    const { userId } = await request.json<{ userId: string }>();

    // Generate pairing code
    const code = generatePairingCode();
    const expiresAt = Date.now() + 10 * 60 * 1000; // 10 minutes

    // Store code in D1
    await env.DB.prepare(
      `INSERT INTO pairing_codes (code, user_id, expires_at, created_at)
       VALUES (?, ?, ?, CURRENT_TIMESTAMP)`
    )
      .bind(code, userId, expiresAt)
      .run();

    return Response.json({
      code,
      expiresAt,
      expiresIn: 600, // seconds
    });
  }

  // POST /api/auth/pair/confirm - Confirm pairing with code
  if (url.pathname === '/api/auth/pair/confirm' && request.method === 'POST') {
    const { code, deviceId, deviceName } = await request.json<{
      code: string;
      deviceId: string;
      deviceName: string;
    }>();

    // Look up code
    const result = await env.DB.prepare(
      'SELECT * FROM pairing_codes WHERE code = ? AND expires_at > ? AND used = 0'
    )
      .bind(code, Date.now())
      .first();

    if (!result) {
      return Response.json({ error: 'Invalid or expired code' }, { status: 400 });
    }

    const userId = result.user_id as string;

    // Mark code as used
    await env.DB.prepare('UPDATE pairing_codes SET used = 1 WHERE code = ?')
      .bind(code)
      .run();

    // Register device
    await env.DB.prepare(
      `INSERT INTO devices (device_id, user_id, device_name, last_seen, created_at)
       VALUES (?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
       ON CONFLICT(device_id) DO UPDATE SET
         user_id = excluded.user_id,
         device_name = excluded.device_name,
         last_seen = CURRENT_TIMESTAMP`
    )
      .bind(deviceId, userId, deviceName)
      .run();

    // Generate device JWT (long-lived, 30 days)
    const deviceToken = await generateDeviceToken(userId, deviceId, env);

    return Response.json({
      success: true,
      token: deviceToken,
      expiresIn: 30 * 24 * 60 * 60, // 30 days in seconds
    });
  }

  // POST /api/auth/refresh - Refresh device token
  if (url.pathname === '/api/auth/refresh' && request.method === 'POST') {
    const { deviceId, token } = await request.json<{ deviceId: string; token: string }>();

    // Verify existing token (simplified)
    // In production, properly verify JWT signature
    const userId = await verifyDeviceToken(token, env);
    if (!userId) {
      return Response.json({ error: 'Invalid token' }, { status: 401 });
    }

    // Generate new token
    const newToken = await generateDeviceToken(userId, deviceId, env);

    return Response.json({
      token: newToken,
      expiresIn: 30 * 24 * 60 * 60,
    });
  }

  return new Response('Not Found', { status: 404 });
}

/**
 * Generate a JWT for device authentication using HMAC-SHA256
 */
async function generateDeviceToken(userId: string, deviceId: string, env: Env): Promise<string> {
  const header = {
    alg: 'HS256',
    typ: 'JWT',
  };

  const payload = {
    userId,
    deviceId,
    type: 'device',
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60, // 30 days
  };

  // Base64URL encode header and payload
  const encodedHeader = base64urlEncode(JSON.stringify(header));
  const encodedPayload = base64urlEncode(JSON.stringify(payload));

  // Create signature using HMAC-SHA256
  const message = `${encodedHeader}.${encodedPayload}`;
  const signature = await signHmacSha256(message, env.JWT_SECRET);
  const encodedSignature = base64urlEncode(signature);

  return `${message}.${encodedSignature}`;
}

/**
 * Verify device token and extract userId
 */
async function verifyDeviceToken(token: string, env: Env): Promise<string | null> {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) {
      return null;
    }

    const [encodedHeader, encodedPayload, encodedSignature] = parts;

    // Verify signature
    const message = `${encodedHeader}.${encodedPayload}`;
    const expectedSignature = await signHmacSha256(message, env.JWT_SECRET);
    const expectedEncoded = base64urlEncode(expectedSignature);

    if (encodedSignature !== expectedEncoded) {
      return null; // Invalid signature
    }

    // Decode and verify payload
    const payload = JSON.parse(base64urlDecode(encodedPayload));

    // Check expiration
    if (payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }

    // Check token type
    if (payload.type !== 'device') {
      return null;
    }

    return payload.userId;
  } catch (error) {
    return null;
  }
}

/**
 * Sign a message using HMAC-SHA256
 */
async function signHmacSha256(message: string, secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return arrayBufferToString(signature);
}

/**
 * Base64URL encode (URL-safe base64)
 */
function base64urlEncode(str: string): string {
  const base64 = btoa(str);
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

/**
 * Base64URL decode
 */
function base64urlDecode(str: string): string {
  // Add padding if needed
  let base64 = str.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4) {
    base64 += '=';
  }
  return atob(base64);
}

/**
 * Convert ArrayBuffer to string
 */
function arrayBufferToString(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return binary;
}
