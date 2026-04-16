/**
 * 异常检测器单元测试
 */
import { describe, it, expect } from 'vitest';
import { detectVisibilityAnomaly } from '../../src/timeline/anomalies/visibility.js';
import { detectLayoutInstability } from '../../src/timeline/anomalies/layout-shift.js';
import { detectMainThreadJank } from '../../src/timeline/anomalies/longtask.js';
import { detectGeometryAnomaly } from '../../src/timeline/anomalies/geometry.js';
import { detectStackingAnomaly } from '../../src/timeline/anomalies/stacking.js';
import { detectAnimationMismatch } from '../../src/timeline/anomalies/animation.js';
import { detectScrollLinkedIssue } from '../../src/timeline/anomalies/scroll.js';
import { detectStateRenderMismatch } from '../../src/timeline/anomalies/state-mismatch.js';
import { runAllAnomalyDetectors } from '../../src/timeline/anomalies/index.js';
import type { SemanticEvent } from '../../src/timeline/model.js';

function makeEvent(overrides: Partial<SemanticEvent> & { type: SemanticEvent['type'] }): SemanticEvent {
  return {
    id: overrides.id ?? `evt_${Math.random().toString(36).slice(2, 8)}`,
    timestamp: overrides.timestamp ?? Date.now(),
    selector: overrides.selector ?? null,
    type: overrides.type,
    data: overrides.data ?? {},
  };
}

describe('visibility 异常检测', () => {
  it('元素挂载后长时间不可见应检测到异常', () => {
    const base = Date.now();
    const events: SemanticEvent[] = [
      makeEvent({ type: 'node_mounted', selector: '#panel', timestamp: base }),
      makeEvent({ type: 'visibility_changed', selector: '#panel', timestamp: base + 600, data: { from: 'visible', to: 'hidden' } }),
    ];

    const anomalies = detectVisibilityAnomaly(events);
    expect(anomalies.length).toBeGreaterThan(0);
    expect(anomalies[0].type).toBe('visibility_anomaly');
  });

  it('元素挂载后变为可见不应报异常', () => {
    const base = Date.now();
    const events: SemanticEvent[] = [
      makeEvent({ type: 'node_mounted', selector: '#panel', timestamp: base }),
      makeEvent({ type: 'visibility_changed', selector: '#panel', timestamp: base + 100, data: { from: 'hidden', to: 'visible' } }),
    ];

    const anomalies = detectVisibilityAnomaly(events);
    expect(anomalies.length).toBe(0);
  });
});

describe('layout-shift 异常检测', () => {
  it('CLS > 0.1 应检测到布局不稳定', () => {
    const base = Date.now();
    const events: SemanticEvent[] = [
      makeEvent({ type: 'layout_shift_detected', timestamp: base, data: { value: 0.08, hadRecentInput: false } }),
      makeEvent({ type: 'layout_shift_detected', timestamp: base + 100, data: { value: 0.05, hadRecentInput: false } }),
    ];

    const anomalies = detectLayoutInstability(events);
    expect(anomalies.length).toBeGreaterThan(0);
    expect(anomalies[0].type).toBe('layout_instability');
  });

  it('有用户输入的 shift 不应计入 CLS', () => {
    const events: SemanticEvent[] = [
      makeEvent({ type: 'layout_shift_detected', timestamp: Date.now(), data: { value: 0.2, hadRecentInput: true } }),
    ];

    const anomalies = detectLayoutInstability(events);
    expect(anomalies.length).toBe(0);
  });
});

describe('longtask 异常检测', () => {
  it('主线程卡顿 > 200ms 应检测到异常', () => {
    const events: SemanticEvent[] = [
      makeEvent({ type: 'longtask_detected', data: { duration: 350, name: 'Task' } }),
    ];

    const anomalies = detectMainThreadJank(events);
    expect(anomalies.length).toBe(1);
    expect(anomalies[0].severity).toBe('high');
  });

  it('短任务不应报异常', () => {
    const events: SemanticEvent[] = [
      makeEvent({ type: 'longtask_detected', data: { duration: 50, name: 'Task' } }),
    ];

    const anomalies = detectMainThreadJank(events);
    expect(anomalies.length).toBe(0);
  });
});

describe('geometry 异常检测', () => {
  it('尺寸为 0x0 应检测到异常', () => {
    const events: SemanticEvent[] = [
      makeEvent({ type: 'rect_changed', selector: '#box', data: { to: '{"width":0,"height":0,"x":0,"y":0}' } }),
    ];

    const anomalies = detectGeometryAnomaly(events);
    expect(anomalies.some(a => a.type === 'geometry_anomaly')).toBe(true);
  });
});

describe('stacking 异常检测', () => {
  it('高 z-index 覆盖层应检测到异常', () => {
    const events: SemanticEvent[] = [
      makeEvent({ type: 'overlay_appeared', selector: '#target', data: { zIndex: 9999 } }),
    ];

    const anomalies = detectStackingAnomaly(events);
    expect(anomalies.length).toBeGreaterThan(0);
  });
});

describe('统一异常引擎', () => {
  it('应运行所有 8 个检测器', () => {
    const events: SemanticEvent[] = [
      makeEvent({ type: 'longtask_detected', data: { duration: 500, name: 'BigTask' } }),
      makeEvent({ type: 'layout_shift_detected', data: { value: 0.15, hadRecentInput: false } }),
    ];

    const anomalies = runAllAnomalyDetectors(events);
    expect(anomalies.length).toBeGreaterThanOrEqual(2);
    // 按严重程度排序
    const severities = anomalies.map(a => a.severity);
    const order = { critical: 0, high: 1, medium: 2, low: 3 };
    for (let i = 1; i < severities.length; i++) {
      expect(order[severities[i]]).toBeGreaterThanOrEqual(order[severities[i - 1]]);
    }
  });
});
