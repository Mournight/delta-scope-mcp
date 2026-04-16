/**
 * Delta 合并规则单元测试
 */
import { describe, it, expect } from 'vitest';
import { mergeStyleChanges, mergeAnimationProgress, filterByFocus, removeNoChange, compileDelta } from '../../src/timeline/delta.js';
import type { SemanticEvent } from '../../src/timeline/model.js';

function makeEvent(overrides: Partial<SemanticEvent> & { type: SemanticEvent['type']; selector: string }): SemanticEvent {
  return {
    id: overrides.id ?? `evt_${Math.random().toString(36).slice(2, 8)}`,
    timestamp: overrides.timestamp ?? Date.now(),
    selector: overrides.selector,
    type: overrides.type,
    data: overrides.data ?? {},
  };
}

describe('delta 合并规则', () => {
  it('同节点 50ms 内连续 style 变化应合并', () => {
    const base = Date.now();
    const events: SemanticEvent[] = [
      makeEvent({ type: 'style_changed', selector: '#panel', timestamp: base, data: { fromValues: { opacity: '0' }, toValues: { opacity: '0.2' } } }),
      makeEvent({ type: 'style_changed', selector: '#panel', timestamp: base + 20, data: { fromValues: { opacity: '0.2' }, toValues: { opacity: '0.5' } } }),
      makeEvent({ type: 'style_changed', selector: '#panel', timestamp: base + 40, data: { fromValues: { opacity: '0.5' }, toValues: { opacity: '0.8' } } }),
    ];

    const result = mergeStyleChanges(events);
    expect(result.length).toBeLessThan(events.length);
  });

  it('超过 50ms 的 style 变化不应合并', () => {
    const base = Date.now();
    const events: SemanticEvent[] = [
      makeEvent({ type: 'style_changed', selector: '#panel', timestamp: base, data: {} }),
      makeEvent({ type: 'style_changed', selector: '#panel', timestamp: base + 100, data: {} }),
    ];

    const result = mergeStyleChanges(events);
    expect(result.length).toBe(2);
  });

  it('不同选择器的 style 变化不应合并', () => {
    const base = Date.now();
    const events: SemanticEvent[] = [
      makeEvent({ type: 'style_changed', selector: '#a', timestamp: base, data: {} }),
      makeEvent({ type: 'style_changed', selector: '#b', timestamp: base + 10, data: {} }),
    ];

    const result = mergeStyleChanges(events);
    expect(result.length).toBe(2);
  });

  it('非 focus 节点应被过滤', () => {
    const events: SemanticEvent[] = [
      makeEvent({ type: 'style_changed', selector: '#focused', timestamp: Date.now(), data: {} }),
      makeEvent({ type: 'style_changed', selector: '#unfocused', timestamp: Date.now(), data: {} }),
    ];

    const focusSelectors = new Set(['#focused']);
    const result = filterByFocus(events, focusSelectors);
    expect(result.length).toBe(1);
    expect(result[0].selector).toBe('#focused');
  });

  it('无变化的事件应被移除', () => {
    const events: SemanticEvent[] = [
      makeEvent({ type: 'style_changed', selector: '#a', timestamp: Date.now(), data: { fromValues: { opacity: '1' }, toValues: { opacity: '1' } } }),
      makeEvent({ type: 'style_changed', selector: '#b', timestamp: Date.now(), data: { fromValues: { opacity: '0' }, toValues: { opacity: '1' } } }),
    ];

    const result = removeNoChange(events);
    expect(result.length).toBe(1);
    expect(result[0].selector).toBe('#b');
  });

  it('完整 delta 编译管线', () => {
    const base = Date.now();
    const events: SemanticEvent[] = [
      makeEvent({ type: 'style_changed', selector: '#panel', timestamp: base, data: { fromValues: { opacity: '0' }, toValues: { opacity: '0.3' } } }),
      makeEvent({ type: 'style_changed', selector: '#panel', timestamp: base + 30, data: { fromValues: { opacity: '0.3' }, toValues: { opacity: '0.7' } } }),
      makeEvent({ type: 'style_changed', selector: '#panel', timestamp: base + 60, data: { fromValues: { opacity: '0.7' }, toValues: { opacity: '1' } } }),
      makeEvent({ type: 'style_changed', selector: '#other', timestamp: base + 10, data: {} }),
    ];

    const focusSelectors = new Set(['#panel']);
    const result = compileDelta(events, focusSelectors);

    // #other 应被过滤，#panel 的 3 次 style 变化应合并
    expect(result.every(e => e.selector === '#panel')).toBe(true);
    expect(result.length).toBeLessThanOrEqual(3);
  });
});
