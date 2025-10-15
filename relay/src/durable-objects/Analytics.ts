/**
 * Analytics Durable Object
 *
 * Aggregates analytics events before sending to external systems (ClickHouse, etc.)
 * Batches events to reduce overhead
 */

import type { Env } from '../index';

interface AnalyticsEvent {
  type: string;
  userId: string;
  sessionId?: string;
  data: Record<string, any>;
  timestamp: number;
}

export class AnalyticsDurableObject {
  private state: DurableObjectState;
  private env: Env;
  private eventBuffer: AnalyticsEvent[] = [];
  private flushTimer: number | null = null;

  constructor(state: DurableObjectState, env: Env) {
    this.state = state;
    this.env = env;

    // Restore buffer from storage
    this.state.blockConcurrencyWhile(async () => {
      const stored = await this.state.storage.get<AnalyticsEvent[]>('buffer');
      if (stored) {
        this.eventBuffer = stored;
      }
    });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    // POST /track - Track event
    if (request.method === 'POST' && url.pathname.endsWith('/track')) {
      const event = await request.json<AnalyticsEvent>();
      await this.trackEvent(event);
      return Response.json({ success: true });
    }

    // POST /flush - Force flush buffer
    if (request.method === 'POST' && url.pathname.endsWith('/flush')) {
      await this.flush();
      return Response.json({ success: true, flushed: this.eventBuffer.length });
    }

    return new Response('Not Found', { status: 404 });
  }

  /**
   * Track an analytics event
   */
  private async trackEvent(event: AnalyticsEvent) {
    this.eventBuffer.push(event);

    // Save buffer to storage
    await this.state.storage.put('buffer', this.eventBuffer);

    // Schedule flush if not already scheduled
    if (!this.flushTimer) {
      this.flushTimer = setTimeout(() => this.flush(), 30000) as unknown as number; // Flush every 30s
    }

    // Flush immediately if buffer is large
    if (this.eventBuffer.length >= 100) {
      await this.flush();
    }
  }

  /**
   * Flush events to queue
   */
  private async flush() {
    if (this.eventBuffer.length === 0) return;

    try {
      // Send to analytics queue
      await this.env.ANALYTICS_QUEUE.sendBatch(
        this.eventBuffer.map((event) => ({
          body: event,
        }))
      );

      // Clear buffer
      this.eventBuffer = [];
      await this.state.storage.delete('buffer');

      // Clear timer
      if (this.flushTimer) {
        clearTimeout(this.flushTimer);
        this.flushTimer = null;
      }
    } catch (error) {
      console.error('Failed to flush analytics:', error);
      // Keep buffer for retry
    }
  }
}
