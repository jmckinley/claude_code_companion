/**
 * Cost Tracker Tests
 */

import { describe, it, expect } from 'vitest';
import { CostTracker, CLAUDE_PRICING } from './CostTracker';

describe('CostTracker', () => {
  describe('calculateCost', () => {
    it('should calculate cost correctly for Sonnet', () => {
      const tracker = new CostTracker({} as any);

      const result = tracker.calculateCost(1000, 500, 'claude-3-sonnet');

      const expectedInputCost = 1000 * CLAUDE_PRICING['claude-3-sonnet'].input;
      const expectedOutputCost = 500 * CLAUDE_PRICING['claude-3-sonnet'].output;
      const expectedTotal = expectedInputCost + expectedOutputCost;

      expect(result.cost).toBe(expectedTotal);
      expect(result.inputTokens).toBe(1000);
      expect(result.outputTokens).toBe(500);
      expect(result.model).toBe('claude-3-sonnet');
    });

    it('should calculate cost correctly for Opus', () => {
      const tracker = new CostTracker({} as any);

      const result = tracker.calculateCost(1000, 500, 'claude-3-opus');

      const expectedInputCost = 1000 * CLAUDE_PRICING['claude-3-opus'].input;
      const expectedOutputCost = 500 * CLAUDE_PRICING['claude-3-opus'].output;
      const expectedTotal = expectedInputCost + expectedOutputCost;

      expect(result.cost).toBe(expectedTotal);
      expect(result.model).toBe('claude-3-opus');
    });

    it('should default to Sonnet if model not specified', () => {
      const tracker = new CostTracker({} as any);

      const result = tracker.calculateCost(1000, 500);

      expect(result.model).toBe('claude-3-sonnet');
    });
  });

  describe('estimateCostForContext', () => {
    it('should estimate cost for given context size', () => {
      const tracker = new CostTracker({} as any);

      const contextTokens = 10000;
      const avgResponseTokens = 500;

      const estimate = tracker.estimateCostForContext(contextTokens, avgResponseTokens);

      const expectedCost = tracker.calculateCost(contextTokens, avgResponseTokens).cost;

      expect(estimate).toBe(expectedCost);
      expect(estimate).toBeGreaterThan(0);
    });
  });
});
