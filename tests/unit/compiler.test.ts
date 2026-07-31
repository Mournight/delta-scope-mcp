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

  it('应保留同一 rrweb mutation 中的文本替换和其他节点变更', () => {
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
          source: 'rrweb',
          type: '3',
          data: {
            type: 3,
            data: {
              source: 0,
              adds: [
                { parentId: 10, node: { id: 11, type: 3, textContent: '22' } },
                { parentId: 20, node: { id: 21, type: 1, tagName: 'div' } },
              ],
              removes: [
                { parentId: 10, id: 12 },
                { parentId: 20, id: 22 },
              ],
              attributes: [{ id: 30, key: 'class', value: 'active' }],
            },
          },
        }),
      ],
      semanticEvents: [],
      anomalies: [],
      keyframeRefs: [],
      summary: null,
    };

    const { semanticEvents } = compileWindow(window, new Set());
    expect(semanticEvents.some(e => e.type === 'text_changed')).toBe(true);
    expect(semanticEvents.some(e => e.type === 'node_mounted')).toBe(true);
    expect(semanticEvents.some(e => e.type === 'node_unmounted')).toBe(true);
    expect(semanticEvents.some(e => e.type === 'style_changed')).toBe(true);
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

  it('应保留无限 CSS 动画的当前迭代进度，而不是把累计 currentTime 截成 1', () => {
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
          source: 'animation',
          type: 'sample',
          data: {
            animations: [{
              name: 'spin',
              targetSelector: '#spinner',
              playState: 'running',
              currentTime: 3500,
              duration: 1000,
              delay: 0,
              progress: 0.5,
              currentIteration: 3,
            }],
          },
        }),
      ],
      semanticEvents: [],
      anomalies: [],
      keyframeRefs: [],
      summary: null,
    };

    const { semanticEvents } = compileWindow(window, new Set());
    const animation = semanticEvents.find(event => event.type === 'animation_progressed');
    expect(animation?.data.progress).toBe(0.5);
    expect(animation?.data.currentIteration).toBe(3);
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
