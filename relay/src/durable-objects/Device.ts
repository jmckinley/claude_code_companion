/**
 * Device Durable Object
 *
 * Control channel for companion daemons. Handles:
 * - Persistent WebSocket connection from companion
 * - Session start notifications from API
 * - Broadcasting start_session messages to companion
 * - Device presence/heartbeat tracking
 */

import type { Env } from '../index';

interface DeviceState {
  deviceId: string;
  userId: string;
  lastSeen: number;
  connectedAt: number;
}

interface DeviceClient {
  ws: WebSocket;
  clientId: string;
  deviceId: string;
  userId: string;
  connectedAt: number;
}

export class DeviceDurableObject {
  private state: DurableObjectState;
  private env: Env;
  private client: DeviceClient | null = null;
  private deviceState: DeviceState | null = null;

  constructor(state: DurableObjectState, env: Env) {
    this.state = state;
    this.env = env;

    // Restore state from storage
    this.state.blockConcurrencyWhile(async () => {
      const stored = await this.state.storage.get<DeviceState>('device');
      if (stored) {
        this.deviceState = stored;
      }
    });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    // WebSocket upgrade for companion connection
    if (request.headers.get('Upgrade') === 'websocket') {
      return this.handleWebSocketUpgrade(request);
    }

    // HTTP API for notifying device of new sessions
    if (request.method === 'POST' && url.pathname.endsWith('/notify-session')) {
      return this.handleNotifySession(request);
    }

    if (request.method === 'GET' && url.pathname.endsWith('/status')) {
      return this.handleStatus(request);
    }

    return new Response('Not Found', { status: 404 });
  }

  /**
   * Handle WebSocket connection from companion daemon
   */
  private async handleWebSocketUpgrade(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const deviceId = url.searchParams.get('deviceId');
    const clientId = url.searchParams.get('clientId') || crypto.randomUUID();
    const userId = request.headers.get('x-user-id') || '';

    if (!deviceId) {
      return new Response('Missing deviceId', { status: 400 });
    }

    // Create WebSocket pair
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    // Accept WebSocket connection
    server.accept();

    // If there's an existing connection, close it
    if (this.client) {
      this.client.ws.close(1000, 'New connection from device');
    }

    // Store new client
    this.client = {
      ws: server,
      clientId,
      deviceId,
      userId,
      connectedAt: Date.now(),
    };

    // Update device state
    this.deviceState = {
      deviceId,
      userId,
      lastSeen: Date.now(),
      connectedAt: Date.now(),
    };
    await this.saveState();

    // Update last_seen in D1
    await this.updateDeviceLastSeen(deviceId, userId);

    // Set up message handlers
    server.addEventListener('message', (event) => {
      this.handleWebSocketMessage(clientId, event.data);
    });

    server.addEventListener('close', () => {
      this.handleWebSocketClose(clientId);
    });

    server.addEventListener('error', (event) => {
      console.error('[Device DO] WebSocket error:', event);
      this.handleWebSocketClose(clientId);
    });

    // Send welcome message
    server.send(
      JSON.stringify({
        type: 'welcome',
        timestamp: Date.now(),
        data: {
          clientId,
          deviceId,
        },
      })
    );

    console.log(`[Device DO] Companion connected: deviceId=${deviceId}, userId=${userId}`);

    return new Response(null, {
      status: 101,
      webSocket: client,
    });
  }

  /**
   * Handle incoming WebSocket message from companion
   */
  private handleWebSocketMessage(clientId: string, data: string | ArrayBuffer) {
    if (!this.client || this.client.clientId !== clientId) return;

    try {
      const message = typeof data === 'string' ? JSON.parse(data) : null;
      if (!message) return;

      // Handle heartbeat/ping
      if (message.type === 'ping' || message.type === 'heartbeat') {
        this.client.ws.send(
          JSON.stringify({
            type: 'pong',
            timestamp: Date.now(),
          })
        );

        // Update last_seen
        if (this.deviceState) {
          this.deviceState.lastSeen = Date.now();
          this.saveState();
        }
      }
    } catch (error) {
      console.error('[Device DO] Error handling message:', error);
    }
  }

  /**
   * Handle WebSocket close
   */
  private handleWebSocketClose(clientId: string) {
    if (this.client && this.client.clientId === clientId) {
      console.log(`[Device DO] Companion disconnected: deviceId=${this.client.deviceId}`);
      this.client = null;
    }
  }

  /**
   * Handle HTTP notification of new session
   * Called by sessions API when a session is created
   */
  private async handleNotifySession(request: Request): Promise<Response> {
    try {
      const body = await request.json<{
        sessionId: string;
        deviceId: string;
        recording: boolean;
      }>();

      console.log(`[Device DO] Notifying device of new session: ${body.sessionId}`);

      // If companion is connected, send start_session message
      if (this.client) {
        const startSessionMsg = {
          type: 'start_session',
          timestamp: Date.now(),
          data: {
            sessionId: body.sessionId,
            deviceId: body.deviceId,
            recording: body.recording ?? true,
          },
        };

        this.client.ws.send(JSON.stringify(startSessionMsg));
        console.log(`[Device DO] Sent start_session to companion: sessionId=${body.sessionId}`);

        return Response.json({ success: true, delivered: true });
      } else {
        console.log(`[Device DO] No companion connected, cannot deliver start_session`);
        return Response.json({ success: true, delivered: false });
      }
    } catch (error) {
      console.error('[Device DO] Error notifying session:', error);
      return Response.json({ error: 'Failed to notify device' }, { status: 500 });
    }
  }

  /**
   * Handle status check
   */
  private handleStatus(request: Request): Response {
    return Response.json({
      device: this.deviceState,
      connected: this.client !== null,
      clientId: this.client?.clientId,
    });
  }

  /**
   * Update device last_seen in D1 database
   */
  private async updateDeviceLastSeen(deviceId: string, userId: string) {
    try {
      await this.env.DB.prepare(
        `INSERT INTO devices (device_id, user_id, last_seen, created_at)
         VALUES (?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
         ON CONFLICT(device_id)
         DO UPDATE SET last_seen = CURRENT_TIMESTAMP, user_id = ?`
      )
        .bind(deviceId, userId, userId)
        .run();
    } catch (error) {
      console.error('[Device DO] Failed to update last_seen:', error);
    }
  }

  /**
   * Save device state to Durable Object storage
   */
  private async saveState() {
    if (this.deviceState) {
      await this.state.storage.put('device', this.deviceState);
    }
  }
}
