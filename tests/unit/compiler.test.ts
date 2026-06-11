/**
 * 语义编译器单元测试
 */
import { describe, it, expect } from 'vitest';
import { compileWindow } from '../../src/timeline/compiler.js';
import type { RawEvent, TimelineWindow } from '../../src/timeline/model.js';

function makeRawEvent(overrides: Partial<RawEvent>): RawEvent {
  return {
    id: `evt_${Math.random().toString(36).slice(2, 8)}`,
    timestamp: Date.now(),
    source: 'rrweb',
    type: 'mutation',
    data: {},
    ...overrides,
  };
}

describe('语义编译器', () => {
  it('应将 rrweb mutation 事件映射为 node_mounted', () => {
    const window: TimelineWindow = {
      id: 'win_test',
      sessionId: 'sess_test',
      focusId: null,
      startTime: Date.now() - 1000,
      endTime: Date.now(),
      status: 'done',
      baseSnapshotRef: '',
      rawEvents: [
        makeRawEvent({ source: 'rrweb', type: '0', data: { type: 3, data: { source: 0, adds: [{ parentId: 1, node: { id: 100, tag: 'div' } }] } } }),
      ],
      semanticEvents: [],
      anomalies: [],
      keyframeRefs: [],
      summary: null,
    };

    const focusSelectors = new Set<string>();
    const { semanticEvents } = compileWindow(window, focusSelectors);
    expect(semanticEvents.some(e => e.type === 'node_mounted')).toBe(true);
  });

  it('应将 focus-observer 事件映射为 style_changed', () => {
    const window: TimelineWindow = {
      id: 'win_test',
      sessionId: 'sess_test',
      focusId: null,
      startTime: Date.now() - 1000,
      endTime: Date.now(),
      status: 'done',
      baseSnapshotRef: '',
      rawEvents: [
        makeRawEvent({
          source: 'focus-observer',
          type: 'change',
          data: { selector: '#panel', changes: { 'style.opacity': { from: '0', to: '1' } } },
        }),
      ],
      semanticEvents: [],
      anomalies: [],
      keyframeRefs: [],
      summary: null,
    };

    const focusSelectors = new Set(['#panel']);
    const { semanticEvents } = compileWindow(window, focusSelectors);
    expect(semanticEvents.some(e => e.type === 'style_changed')).toBe(true);
  });

  it('应将 perf longtask 映射为 longtask_detected', () => {
    const window: TimelineWindow = {
      id: 'win_test',
      sessionId: 'sess_test',
      focusId: null,
      startTime: Date.now() - 1000,
      endTime: Date.now(),
      status: 'done',
      baseSnapshotRef: '',
      rawEvents: [
        makeRawEvent({ source: 'perf', type: 'longtask', data: { duration: 300, name: 'BigTask' } }),
      ],
      semanticEvents: [],
      anomalies: [],
      keyframeRefs: [],
      summary: null,
    };

    const { semanticEvents } = compileWindow(window, new Set());
    expect(semanticEvents.some(e => e.type === 'longtask_detected')).toBe(true);
  });

  it('应生成 compact summary', () => {
    const window: TimelineWindow = {
      id: 'win_test',
      sessionId: 'sess_test',
      focusId: null,
      startTime: Date.now() - 1000,
      endTime: Date.now(),
      status: 'done',
      baseSnapshotRef: '',
      rawEvents: [
        makeRawEvent({ source: 'perf', type: 'longtask', data: { duration: 300, name: 'Task' } }),
      ],
      semanticEvents: [],
      anomalies: [],
      keyframeRefs: [],
      summary: null,
    };

    const { compactSummary } = compileWindow(window, new Set());
    expect(compactSummary.length).toBeGreaterThan(0);
  });
});
