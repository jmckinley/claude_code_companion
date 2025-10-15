/**
 * Session Durable Object
 *
 * Manages a single session's WebSocket connections and state.
 * Handles:
 * - WebSocket hub (multiplex companion ↔ web clients)
 * - Session state (active, paused, recording)
 * - Real-time cost tracking
 * - Pub/sub for multi-user collaboration
 */

import type { Env } from '../index';

interface SessionState {
  sessionId: string;
  userId: string;
  deviceId: string;
  status: 'active' | 'paused' | 'stopped';
  startedAt: number;
  costSoFar: number;
  lastActivity: number;
  recording: boolean;
}

interface WebSocketClient {
  ws: WebSocket;
  clientId: string;
  clientType: 'companion' | 'web' | 'mobile';
  userId: string;
  role: 'owner' | 'collaborator' | 'spectator';
}

export class SessionDurableObject {
  private state: DurableObjectState;
  private env: Env;
  private clients: Map<string, WebSocketClient> = new Map();
  private sessionState: SessionState | null = null;
  private companion: WebSocketClient | null = null;
  private transcriptBuffer: string[] = [];

  constructor(state: DurableObjectState, env: Env) {
    this.state = state;
    this.env = env;

    // Restore state from storage
    this.state.blockConcurrencyWhile(async () => {
      const stored = await this.state.storage.get<SessionState>('session');
      if (stored) {
        this.sessionState = stored;
      }
    });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    // WebSocket upgrade
    if (request.headers.get('Upgrade') === 'websocket') {
      return this.handleWebSocketUpgrade(request);
    }

    // HTTP API for session control
    if (request.method === 'POST' && url.pathname.endsWith('/start')) {
      return this.handleStart(request);
    }

    if (request.method === 'POST' && url.pathname.endsWith('/stop')) {
      return this.handleStop(request);
    }

    if (request.method === 'GET' && url.pathname.endsWith('/status')) {
      return this.handleStatus(request);
    }

    if (request.method === 'GET' && url.pathname.endsWith('/transcript')) {
      return this.handleTranscript(request);
    }

    return new Response('Not Found', { status: 404 });
  }

  /**
   * Handle WebSocket connection upgrade
   */
  private async handleWebSocketUpgrade(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const clientType = url.searchParams.get('clientType') as 'companion' | 'web' | 'mobile';
    const clientId = url.searchParams.get('clientId') || crypto.randomUUID();
    const userId = request.headers.get('x-user-id') || '';
    const role = url.searchParams.get('role') as 'owner' | 'collaborator' | 'spectator' || 'owner';

    // Create WebSocket pair
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    // Accept WebSocket connection
    server.accept();

    // Create client record
    const wsClient: WebSocketClient = {
      ws: server,
      clientId,
      clientType,
      userId,
      role,
    };

    // Store client
    this.clients.set(clientId, wsClient);

    // If this is the companion, store reference
    if (clientType === 'companion') {
      if (this.companion) {
        // Close existing companion connection
        this.companion.ws.close(1000, 'New companion connected');
      }
      this.companion = wsClient;
    }

    // Set up message handlers
    server.addEventListener('message', (event) => {
      this.handleWebSocketMessage(clientId, event.data);
    });

    server.addEventListener('close', () => {
      this.handleWebSocketClose(clientId);
    });

    server.addEventListener('error', (event) => {
      console.error('WebSocket error:', event);
      this.handleWebSocketClose(clientId);
    });

    // Send welcome message
    server.send(
      JSON.stringify({
        type: 'welcome',
        timestamp: Date.now(),
        data: {
          clientId,
          sessionId: this.sessionState?.sessionId,
        },
      })
    );

    // If web client connected and we have a companion, send start_session to companion
    console.log(`[Session DO] Client connected: type=${clientType}, hasSessionState=${!!this.sessionState}, clientsCount=${this.clients.size}`);

    if ((clientType === 'web' || clientType === 'mobile') && this.sessionState) {
      // Find companion in clients (this.companion might be null if DO just woke up)
      const companion = Array.from(this.clients.values()).find(c => c.clientType === 'companion');
      const clientTypes = Array.from(this.clients.values()).map(c => c.clientType).join(', ');
      console.log(`[Session DO] Web client check: foundCompanion=${!!companion}, allClientTypes=[${clientTypes}]`);

      if (companion) {
        const startSessionMsg = {
          type: 'start_session',
          timestamp: Date.now(),
          data: {
            sessionId: this.sessionState.sessionId,
            deviceId: this.sessionState.deviceId,
            recording: this.sessionState.recording,
          },
        };
        console.log('[Session DO] Web client connected, sending start_session to companion:', JSON.stringify(startSessionMsg));
        companion.ws.send(JSON.stringify(startSessionMsg));

        // ALSO broadcast session_started to ALL clients (for companions that missed the direct message)
        this.broadcast({
          type: 'session_started',
          sessionId: this.sessionState.sessionId,
          timestamp: Date.now(),
          data: {
            sessionId: this.sessionState.sessionId,
            deviceId: this.sessionState.deviceId,
            recording: this.sessionState.recording,
          },
        });
      } else {
        console.log('[Session DO] No companion found to send start_session to');
      }
    } else {
      console.log(`[Session DO] Skipping start_session: clientType=${clientType}, sessionState=${this.sessionState?.sessionId || 'null'}`);
    }

    // Broadcast presence update
    this.broadcastPresence();

    return new Response(null, {
      status: 101,
      webSocket: client,
    });
  }

  /**
   * Handle incoming WebSocket message
   */
  private async handleWebSocketMessage(clientId: string, data: string | ArrayBuffer) {
    const client = this.clients.get(clientId);
    if (!client) {
      console.log(`[Session DO] Client ${clientId} not found in clients map`);
      return;
    }

    try {
      let message: any;

      // Handle both text and binary messages
      if (typeof data === 'string') {
        message = JSON.parse(data);
        console.log(`[Session DO] Received message from ${client.clientType}:`, JSON.stringify({
          type: message.type,
          clientType: client.clientType,
          role: client.role,
          hasData: !!message.data
        }));
      } else {
        // Binary data (terminal output)
        message = { type: 'binary', data };
        console.log(`[Session DO] Received binary message from ${client.clientType}`);
      }

      // Route message based on type
      switch (message.type) {
        case 'start_session':
          await this.handleStartSession(client, message);
          break;

        case 'stdin':
          console.log(`[Session DO] Processing stdin message - clientType=${client.clientType}, role=${client.role}`);
          // Forward stdin to companion
          if (client.clientType === 'web' || client.clientType === 'mobile') {
            if (client.role === 'owner' || client.role === 'collaborator') {
              // Find companion in clients (this.companion might be null if DO just woke up)
              const companion = Array.from(this.clients.values()).find(c => c.clientType === 'companion');
              console.log(`[Session DO] Forwarding stdin to companion: found=${!!companion}, totalClients=${this.clients.size}`);
              if (companion) {
                const forwardMsg = JSON.stringify(message);
                console.log(`[Session DO] Sending to companion:`, forwardMsg.substring(0, 200));
                companion.ws.send(forwardMsg);
                console.log(`[Session DO] Stdin forwarded successfully`);
              } else {
                console.log(`[Session DO] ERROR: No companion found to forward stdin to!`);
              }
            } else {
              console.log(`[Session DO] Stdin ignored - role not authorized: ${client.role}`);
            }
          } else {
            console.log(`[Session DO] Stdin ignored - wrong client type: ${client.clientType}`);
          }
          break;

        case 'stdout':
          // Forward stdout from companion to all clients
          if (client.clientType === 'companion') {
            // Handle both nested and flat stdout message formats
            const stdoutData = typeof message.data === 'string' ? message.data : message.data?.data || message.data;
            const sessionId = message.sessionId || message.data?.sessionId;
            console.log(`[Session DO] Processing stdout from companion - dataType=${typeof message.data}, length=${typeof stdoutData === 'string' ? stdoutData.length : 'N/A'}`);
            await this.handleStdout(stdoutData, sessionId);
          }
          break;

        case 'cost_update':
          // Update cost tracking
          if (client.clientType === 'companion') {
            await this.handleCostUpdate(message.cost, message.tokens);
          }
          break;

        case 'alert':
          // Broadcast alert to all clients
          await this.broadcastAlert(message);
          break;

        case 'presence':
          // Update presence
          this.broadcastPresence();
          break;

        default:
          console.warn('[Session DO] Unknown message type:', message.type, 'Raw message:', JSON.stringify(message).substring(0, 200));
      }
    } catch (error) {
      console.error('[Session DO] ERROR handling message:', error);
      console.error('[Session DO] Error details:', {
        clientType: client?.clientType,
        clientId,
        errorMessage: error instanceof Error ? error.message : String(error),
        errorStack: error instanceof Error ? error.stack : undefined
      });
      client.ws.send(
        JSON.stringify({
          type: 'error',
          message: 'Failed to process message',
          timestamp: Date.now(),
        })
      );
    }
  }

  /**
   * Handle WebSocket close
   */
  private handleWebSocketClose(clientId: string) {
    const client = this.clients.get(clientId);
    if (!client) return;

    // Remove client
    this.clients.delete(clientId);

    // If companion disconnected, pause session
    if (client.clientType === 'companion') {
      this.companion = null;
      if (this.sessionState) {
        this.sessionState.status = 'paused';
        this.saveState();
      }
    }

    // Broadcast presence update
    this.broadcastPresence();
  }

  /**
   * Start a new session
   */
  private async handleStartSession(client: WebSocketClient, message: any) {
    if (this.sessionState) {
      // Only send WebSocket message if ws is not null (i.e., not HTTP call)
      if (client.ws) {
        client.ws.send(
          JSON.stringify({
            type: 'error',
            message: 'Session already active',
            timestamp: Date.now(),
          })
        );
      }
      return;
    }

    // Create new session
    this.sessionState = {
      sessionId: message.sessionId || crypto.randomUUID(),
      userId: client.userId,
      deviceId: message.deviceId,
      status: 'active',
      startedAt: Date.now(),
      costSoFar: 0,
      lastActivity: Date.now(),
      recording: message.recording ?? true,
    };

    await this.saveState();

    // Send confirmation (only if WebSocket exists)
    if (client.ws) {
      client.ws.send(
        JSON.stringify({
          type: 'session_started',
          sessionId: this.sessionState.sessionId,
          timestamp: Date.now(),
        })
      );
    }

    // Broadcast to all clients
    this.broadcast({
      type: 'session_started',
      sessionId: this.sessionState.sessionId,
      timestamp: Date.now(),
    });
  }

  /**
   * Handle stdout from companion
   */
  private async handleStdout(data: string, sessionId: string) {
    if (!this.sessionState) return;

    // Update last activity
    this.sessionState.lastActivity = Date.now();

    // Add to transcript buffer (keep last 100 lines)
    this.transcriptBuffer.push(data);
    if (this.transcriptBuffer.length > 100) {
      this.transcriptBuffer.shift();
    }

    // Parse stdout for smart alerts (##OPT patterns)
    const alerts = this.parseAlertsFromOutput(data);
    for (const alert of alerts) {
      await this.broadcastAlert(alert);
    }

    // Broadcast stdout to all web/mobile clients
    this.broadcast(
      {
        type: 'stdout',
        data,
        sessionId,
        timestamp: Date.now(),
      },
      ['web', 'mobile']
    );

    // Record to R2 if recording enabled
    if (this.sessionState.recording) {
      await this.recordEvent({
        type: 'stdout',
        data,
        timestamp: Date.now(),
      });
    }
  }

  /**
   * Handle cost update from companion
   */
  private async handleCostUpdate(cost: number, tokens: number) {
    if (!this.sessionState) return;

    this.sessionState.costSoFar += cost;
    await this.saveState();

    // Broadcast cost update to all clients
    this.broadcast({
      type: 'cost_update',
      cost: this.sessionState.costSoFar,
      tokens,
      timestamp: Date.now(),
    });

    // Check for cost thresholds and send alerts
    await this.checkCostThresholds(this.sessionState.costSoFar);
  }

  /**
   * Parse stdout for smart alerts (##OPT patterns, errors, questions)
   */
  private parseAlertsFromOutput(data: string): any[] {
    const alerts: any[] = [];

    // Detect ##OPT patterns (Claude Code options)
    const optPattern = /##OPT (\d+) (.+)/g;
    let match;
    while ((match = optPattern.exec(data)) !== null) {
      alerts.push({
        type: 'question',
        optionNumber: parseInt(match[1]),
        optionText: match[2],
        timestamp: Date.now(),
      });
    }

    // Detect errors (simplified pattern matching)
    if (data.toLowerCase().includes('error:') || data.toLowerCase().includes('exception:')) {
      alerts.push({
        type: 'error',
        message: data.substring(0, 200), // First 200 chars
        timestamp: Date.now(),
      });
    }

    // Detect completion signals
    if (data.includes('✓') || data.includes('✅') || data.includes('Done')) {
      alerts.push({
        type: 'completion',
        message: 'Task completed',
        timestamp: Date.now(),
      });
    }

    return alerts;
  }

  /**
   * Check if cost thresholds reached and send alerts
   */
  private async checkCostThresholds(cost: number) {
    const thresholds = [5, 10, 25, 50, 100];

    for (const threshold of thresholds) {
      // Check if we just crossed this threshold
      const previousCost = this.sessionState!.costSoFar - cost;
      if (previousCost < threshold && cost >= threshold) {
        await this.broadcastAlert({
          type: 'cost_threshold',
          threshold,
          currentCost: cost,
          message: `Session cost has reached $${threshold}`,
          timestamp: Date.now(),
        });
      }
    }
  }

  /**
   * Broadcast message to all or specific client types
   */
  private broadcast(message: any, clientTypes?: Array<'companion' | 'web' | 'mobile'>) {
    const data = JSON.stringify(message);

    for (const client of this.clients.values()) {
      if (!clientTypes || clientTypes.includes(client.clientType)) {
        try {
          client.ws.send(data);
        } catch (error) {
          console.error('Failed to send to client:', error);
        }
      }
    }
  }

  /**
   * Broadcast alert to all clients + send Web Push
   */
  private async broadcastAlert(alert: any) {
    // Broadcast via WebSocket
    this.broadcast({
      type: 'alert',
      ...alert,
    });

    // Send Web Push notification (if no web clients connected)
    const hasWebClients = Array.from(this.clients.values()).some(
      (c) => c.clientType === 'web' || c.clientType === 'mobile'
    );

    if (!hasWebClients && this.sessionState) {
      // Queue Web Push notification
      await this.env.ANALYTICS_QUEUE.send({
        type: 'web_push',
        userId: this.sessionState.userId,
        alert,
      });
    }
  }

  /**
   * Broadcast presence update (who's connected)
   */
  private broadcastPresence() {
    const presence = Array.from(this.clients.values()).map((client) => ({
      clientId: client.clientId,
      clientType: client.clientType,
      userId: client.userId,
      role: client.role,
    }));

    this.broadcast({
      type: 'presence',
      clients: presence,
      timestamp: Date.now(),
    });
  }

  /**
   * Record event to R2 for session replay
   */
  private async recordEvent(event: any) {
    if (!this.sessionState) return;

    const key = `sessions/${this.sessionState.sessionId}/${Date.now()}.json`;

    try {
      await this.env.RECORDINGS.put(key, JSON.stringify(event), {
        customMetadata: {
          sessionId: this.sessionState.sessionId,
          userId: this.sessionState.userId,
          eventType: event.type,
        },
      });
    } catch (error) {
      console.error('Failed to record event:', error);
    }
  }

  /**
   * Save session state to Durable Object storage
   */
  private async saveState() {
    if (this.sessionState) {
      await this.state.storage.put('session', this.sessionState);
    }
  }

  /**
   * Handle start session API call
   */
  private async handleStart(request: Request): Promise<Response> {
    const body = await request.json<any>();

    await this.handleStartSession(
      {
        ws: null as any, // Not used for HTTP calls
        clientId: 'http',
        clientType: 'web',
        userId: body.userId,
        role: 'owner',
      },
      body
    );

    return Response.json({
      success: true,
      sessionId: this.sessionState?.sessionId,
    });
  }

  /**
   * Handle stop session API call
   */
  private async handleStop(request: Request): Promise<Response> {
    if (!this.sessionState) {
      return Response.json({ error: 'No active session' }, { status: 404 });
    }

    this.sessionState.status = 'stopped';
    await this.saveState();

    // Close all connections
    for (const client of this.clients.values()) {
      client.ws.close(1000, 'Session stopped');
    }

    this.clients.clear();
    this.companion = null;

    return Response.json({ success: true });
  }

  /**
   * Handle status check API call
   */
  private async handleStatus(request: Request): Promise<Response> {
    return Response.json({
      session: this.sessionState,
      clients: Array.from(this.clients.values()).map((c) => ({
        clientId: c.clientId,
        clientType: c.clientType,
        role: c.role,
      })),
      hasCompanion: this.companion !== null,
    });
  }

  /**
   * Handle transcript retrieval API call
   */
  private async handleTranscript(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const limit = parseInt(url.searchParams.get('limit') || '20');

    // Return most recent lines (up to limit)
    const lines = this.transcriptBuffer.slice(-limit);

    return Response.json({
      lines,
      total: this.transcriptBuffer.length,
    });
  }
}
