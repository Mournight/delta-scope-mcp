/**
 * Delta 合并规则单元测试
 */
import { describe, it, expect } from 'vitest';
import { mergeStyleChanges, mergeRectChanges, mergeTextChanges, mergeAnimationProgress, filterByFocus, removeNoChange, compileDelta } from '../../src/timeline/delta.js';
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

  it('应按相邻事件时间合并，而不是始终与首事件比较', () => {
    const base = Date.now();
    const result = mergeStyleChanges([
      makeEvent({ type: 'style_changed', selector: '#panel', timestamp: base, data: { fromValues: { opacity: '0' }, toValues: { opacity: '0.2' } } }),
      makeEvent({ type: 'style_changed', selector: '#panel', timestamp: base + 40, data: { fromValues: { opacity: '0.2' }, toValues: { opacity: '0.5' } } }),
      makeEvent({ type: 'style_changed', selector: '#panel', timestamp: base + 60, data: { fromValues: { opacity: '0.5' }, toValues: { opacity: '1' } } }),
    ]);

    expect(result).toHaveLength(1);
    expect(result[0].data.fromValues).toEqual({ opacity: '0' });
    expect(result[0].data.toValues).toEqual({ opacity: '1' });
    expect(result[0].data.endTime).toBe(base + 60);
  });

  it('应过滤 focus observer 中所有字段都未变化的 style 事件', () => {
    const result = removeNoChange([
      makeEvent({
        type: 'style_changed',
        selector: '#panel',
        data: { changes: { 'style.opacity': { from: '1', to: '1' } } },
      }),
      makeEvent({
        type: 'style_changed',
        selector: '#panel',
        data: { changes: { 'style.opacity': { from: '0', to: '1' } } },
      }),
    ]);

    expect(result).toHaveLength(1);
    expect(result[0].data.changes).toEqual({ 'style.opacity': { from: '0', to: '1' } });
  });

  it('应压缩同一文本节点的重复重写并保留短时间首尾值', () => {
    const base = Date.now();
    const result = mergeTextChanges([
      makeEvent({ type: 'text_changed', selector: '#speed', timestamp: base, data: { parentId: 1, value: '22' } }),
      makeEvent({ type: 'text_changed', selector: '#speed', timestamp: base + 16, data: { parentId: 1, value: '22' } }),
      makeEvent({ type: 'text_changed', selector: '#speed', timestamp: base + 32, data: { parentId: 1, value: '23' } }),
      makeEvent({ type: 'text_changed', selector: '#speed', timestamp: base + 48, data: { parentId: 1, value: '24' } }),
    ]);

    expect(result).toHaveLength(1);
    expect(result[0].data).toMatchObject({ from: '22', to: '24', value: '24', endTime: base + 48 });
  });

  it('应合并连续 rect 变化并保留首末几何状态', () => {
    const base = Date.now();
    const result = mergeRectChanges([
      makeEvent({ type: 'rect_changed', selector: '#panel', timestamp: base, data: { from: '{"x":0}', to: '{"x":4}' } }),
      makeEvent({ type: 'rect_changed', selector: '#panel', timestamp: base + 16, data: { from: '{"x":4}', to: '{"x":8}' } }),
      makeEvent({ type: 'rect_changed', selector: '#panel', timestamp: base + 32, data: { from: '{"x":8}', to: '{"x":12}' } }),
    ]);

    expect(result).toHaveLength(1);
    expect(result[0].data.from).toBe('{"x":0}');
    expect(result[0].data.to).toBe('{"x":12}');
  });

  it('动画没有显式 progress 时仍应按时间关键点压缩', () => {
    const base = Date.now();
    const events = Array.from({ length: 60 }, (_, index) => makeEvent({
      type: 'animation_progressed',
      selector: '#panel',
      timestamp: base + index * 16,
      data: { name: 'fade', currentTime: index * 16, duration: 944 },
    }));

    const result = mergeAnimationProgress(events);

    expect(result).toHaveLength(5);
    expect(result[0].timestamp).toBe(base);
    expect(result[result.length - 1].timestamp).toBe(base + 59 * 16);
    expect(result[2].timestamp).toBe(base + 30 * 16);
  });

  it('同名动画分次运行时不应跨运行合并', () => {
    const base = Date.now();
    const first = Array.from({ length: 20 }, (_, index) => makeEvent({
      type: 'animation_progressed',
      selector: '#panel',
      timestamp: base + index * 50,
      data: { name: 'fade', currentTime: index * 50, duration: 950 },
    }));
    const second = Array.from({ length: 20 }, (_, index) => makeEvent({
      type: 'animation_progressed',
      selector: '#panel',
      timestamp: base + 3000 + index * 50,
      data: { name: 'fade', currentTime: index * 50, duration: 950 },
    }));

    const result = mergeAnimationProgress([...first, ...second]);

    expect(result).toHaveLength(10);
    expect(result[0].timestamp).toBe(base);
    expect(result[5].timestamp).toBe(base + 3000);
  });
});
