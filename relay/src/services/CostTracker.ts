/**
 * Cost Tracking Service
 *
 * Track AI usage costs per session and provide analytics
 */

import type { Env } from '../index';

// Claude pricing (as of 2024)
export const CLAUDE_PRICING = {
  'claude-3-opus': {
    input: 0.015 / 1000, // $0.015 per 1K tokens
    output: 0.075 / 1000, // $0.075 per 1K tokens
  },
  'claude-3-sonnet': {
    input: 0.003 / 1000,
    output: 0.015 / 1000,
  },
  'claude-3-haiku': {
    input: 0.00025 / 1000,
    output: 0.00125 / 1000,
  },
};

export interface CostCalculation {
  inputTokens: number;
  outputTokens: number;
  model: string;
  cost: number;
  timestamp: number;
}

export class CostTracker {
  constructor(private env: Env) {}

  /**
   * Calculate cost for a Claude API call
   */
  calculateCost(
    inputTokens: number,
    outputTokens: number,
    model: keyof typeof CLAUDE_PRICING = 'claude-3-sonnet'
  ): CostCalculation {
    const pricing = CLAUDE_PRICING[model] || CLAUDE_PRICING['claude-3-sonnet'];

    const inputCost = inputTokens * pricing.input;
    const outputCost = outputTokens * pricing.output;
    const totalCost = inputCost + outputCost;

    return {
      inputTokens,
      outputTokens,
      model,
      cost: totalCost,
      timestamp: Date.now(),
    };
  }

  /**
   * Track cost event in database
   */
  async trackCostEvent(
    userId: string,
    sessionId: string,
    calculation: CostCalculation,
    eventType: 'usage' | 'threshold' | 'alert' = 'usage'
  ): Promise<void> {
    const id = crypto.randomUUID();

    await this.env.DB.prepare(
      `INSERT INTO cost_events (id, user_id, session_id, cost, tokens, event_type, timestamp)
       VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`
    )
      .bind(
        id,
        userId,
        sessionId,
        calculation.cost,
        calculation.inputTokens + calculation.outputTokens,
        eventType
      )
      .run();

    // Update session total
    await this.env.DB.prepare(
      `UPDATE sessions
       SET cost_so_far = cost_so_far + ?,
           tokens_used = tokens_used + ?
       WHERE session_id = ?`
    )
      .bind(
        calculation.cost,
        calculation.inputTokens + calculation.outputTokens,
        sessionId
      )
      .run();
  }

  /**
   * Get total cost for a user in current month
   */
  async getMonthlyTotalForUser(userId: string): Promise<number> {
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const result = await this.env.DB.prepare(
      `SELECT SUM(cost) as total
       FROM cost_events
       WHERE user_id = ? AND timestamp >= ?`
    )
      .bind(userId, startOfMonth.toISOString())
      .first();

    return (result?.total as number) || 0;
  }

  /**
   * Get cost breakdown by session
   */
  async getCostBreakdownForUser(
    userId: string,
    limit: number = 10
  ): Promise<Array<{ sessionId: string; cost: number; tokens: number }>> {
    const results = await this.env.DB.prepare(
      `SELECT session_id, SUM(cost) as cost, SUM(tokens) as tokens
       FROM cost_events
       WHERE user_id = ?
       GROUP BY session_id
       ORDER BY cost DESC
       LIMIT ?`
    )
      .bind(userId, limit)
      .all();

    return results.results as any[];
  }

  /**
   * Check if user is approaching budget
   */
  async checkBudget(
    userId: string,
    budgetLimit: number
  ): Promise<{ withinBudget: boolean; percentUsed: number; remaining: number }> {
    const monthlyTotal = await this.getMonthlyTotalForUser(userId);
    const percentUsed = (monthlyTotal / budgetLimit) * 100;
    const remaining = Math.max(0, budgetLimit - monthlyTotal);

    return {
      withinBudget: monthlyTotal < budgetLimit,
      percentUsed,
      remaining,
    };
  }

  /**
   * Estimate cost for a given context size
   */
  estimateCostForContext(
    contextTokens: number,
    averageResponseTokens: number = 500,
    model: keyof typeof CLAUDE_PRICING = 'claude-3-sonnet'
  ): number {
    const calculation = this.calculateCost(contextTokens, averageResponseTokens, model);
    return calculation.cost;
  }
}
