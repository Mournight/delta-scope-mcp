/**
 * Summary 生成器单元测试
 */
import { describe, it, expect } from 'vitest';
import { generateDeterministicSummary, generateAnomalyFixSummary } from '../../src/timeline/summary.js';
import type { SemanticEvent, Anomaly } from '../../src/timeline/model.js';

function makeEvent(overrides: Partial<SemanticEvent> & { type: SemanticEvent['type'] }): SemanticEvent {
  return {
    id: `evt_${Math.random().toString(36).slice(2, 8)}`,
    timestamp: Date.now(),
    selector: overrides.selector ?? null,
    type: overrides.type,
    data: overrides.data ?? {},
  };
}

describe('deterministic summary', () => {
  it('点击后无变化应生成基本摘要', () => {
    const summary = generateDeterministicSummary({
      action: 'click',
      semanticEvents: [],
      anomalies: [],
      startTime: Date.now() - 500,
      endTime: Date.now(),
    });
    expect(summary).toContain('点击后');
    expect(summary).toContain('500ms');
  });

  it('应包含元素变化计数', () => {
    const summary = generateDeterministicSummary({
      action: 'click',
      semanticEvents: [
        makeEvent({ type: 'node_mounted', selector: '#panel' }),
        makeEvent({ type: 'node_mounted', selector: '#btn' }),
        makeEvent({ type: 'visibility_changed', selector: '#panel', data: { from: 'hidden', to: 'visible' } }),
      ],
      anomalies: [],
      startTime: Date.now() - 1000,
      endTime: Date.now(),
    });
    expect(summary).toContain('新增 2 个元素');
    expect(summary).toContain('1 次可见性变化');
  });

  it('应包含异常信息', () => {
    const anomalies: Anomaly[] = [{
      type: 'layout_instability',
      severity: 'high',
      confidence: 0.9,
      title: 'CLS 过高',
      evidenceEventIds: [],
      details: {},
      likelyReason: 'test',
      fixHints: [],
    }];

    const summary = generateDeterministicSummary({
      action: 'click',
      semanticEvents: [],
      anomalies,
      startTime: Date.now() - 500,
      endTime: Date.now(),
    });
    expect(summary).toContain('1 个严重异常');
  });

  it('应包含 CLS 信息', () => {
    const summary = generateDeterministicSummary({
      action: 'scroll',
      semanticEvents: [
        makeEvent({ type: 'layout_shift_detected', data: { value: 0.12, hadRecentInput: false } }),
      ],
      anomalies: [],
      startTime: Date.now() - 500,
      endTime: Date.now(),
    });
    expect(summary).toContain('CLS=');
  });
});

describe('anomaly fix summary', () => {
  it('无异常应返回无异常', () => {
    expect(generateAnomalyFixSummary([])).toBe('无异常。');
  });

  it('严重异常应包含修复建议', () => {
    const anomalies: Anomaly[] = [{
      type: 'main_thread_jank',
      severity: 'critical',
      confidence: 0.9,
      title: '主线程卡顿 500ms',
      evidenceEventIds: [],
      details: {},
      likelyReason: '长任务阻塞',
      fixHints: ['拆分任务'],
    }];

    const summary = generateAnomalyFixSummary(anomalies);
    expect(summary).toContain('主线程卡顿');
    expect(summary).toContain('拆分任务');
  });
});
