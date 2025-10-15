/**
 * Devices Handler
 *
 * API for managing and listing user's companion devices
 */

import type { Env } from '../index';

export async function handleDevices(
  request: Request,
  env: Env,
  ctx: ExecutionContext
): Promise<Response> {
  const url = new URL(request.url);
  const userId = request.headers.get('x-user-id')!;

  // GET /api/devices - List user's devices
  if (url.pathname === '/api/devices' && request.method === 'GET') {
    const results = await env.DB.prepare(
      `SELECT device_id, device_name, last_seen, created_at
       FROM devices
       WHERE user_id = ?
       ORDER BY last_seen DESC`
    )
      .bind(userId)
      .all();

    return Response.json({
      devices: results.results,
      total: results.results.length,
    });
  }

  // GET /api/devices/:id - Get device details
  if (url.pathname.match(/\/api\/devices\/[^/]+$/) && request.method === 'GET') {
    const deviceId = url.pathname.split('/').pop()!;

    const device = await env.DB.prepare(
      'SELECT * FROM devices WHERE device_id = ? AND user_id = ?'
    )
      .bind(deviceId, userId)
      .first();

    if (!device) {
      return new Response('Device not found', { status: 404 });
    }

    return Response.json(device);
  }

  // PUT /api/devices/:id - Update device (e.g., rename)
  if (url.pathname.match(/\/api\/devices\/[^/]+$/) && request.method === 'PUT') {
    const deviceId = url.pathname.split('/').pop()!;
    const body = await request.json<{ device_name?: string }>();

    // Verify ownership
    const device = await env.DB.prepare(
      'SELECT * FROM devices WHERE device_id = ? AND user_id = ?'
    )
      .bind(deviceId, userId)
      .first();

    if (!device) {
      return new Response('Device not found', { status: 404 });
    }

    // Update device
    await env.DB.prepare(
      `UPDATE devices
       SET device_name = COALESCE(?, device_name)
       WHERE device_id = ?`
    )
      .bind(body.device_name || null, deviceId)
      .run();

    return Response.json({ success: true });
  }

  return new Response('Not Found', { status: 404 });
}
