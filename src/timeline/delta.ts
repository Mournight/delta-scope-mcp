/**
 * Delta 计算与合并规则
 * - 同节点 50ms 内连续 style 变化 → 合并为一条（取首末值）
 * - 同一 batch mutation → 合并
 * - 同一动画推进 → 取关键节点（start/25%/50%/75%/end）
 * - 非 focus 节点 → 不输出到 semantic layer
 * - 无变化的 watch_field → 不输出
 */
import type { SemanticEvent, SemanticEventType } from './model.js';
import { createModuleLogger } from '../utils/logger.js';

const log = createModuleLogger('delta');

/** 合并窗口：50ms */
const MERGE_WINDOW_MS = 50;

/** 动画关键百分比 */
const ANIMATION_KEY_POINTS = [0, 0.25, 0.5, 0.75, 1.0];

/**
 * 合并连续的 style 变化事件
 * 同节点 50ms 内的 style 变化合并为一条
 */
export function mergeStyleChanges(events: SemanticEvent[]): SemanticEvent[] {
  if (events.length <= 1) return events;

  const result: SemanticEvent[] = [];
  const buckets = new Map<string, SemanticEvent[]>(); // selector -> events

  // 按选择器分组
  for (const event of events) {
    if (event.type !== 'style_changed' || !event.selector) {
      result.push(event);
      continue;
    }
    const key = event.selector;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(event);
  }

  // 对每个选择器的事件进行合并
  for (const [, group] of buckets) {
    group.sort((a, b) => a.timestamp - b.timestamp);
    let merged: SemanticEvent | null = null;

    for (const event of group) {
      if (!merged) {
        merged = { ...event, data: { ...event.data } };
        continue;
      }

      const gap = event.timestamp - merged.timestamp;
      if (gap <= MERGE_WINDOW_MS) {
        // 合并：保留首末值
        merged.data.endTime = event.timestamp;
        merged.data.toValues = event.data.toValues ?? event.data;
        merged.timestamp = Math.min(merged.timestamp, event.timestamp);
      } else {
        result.push(merged);
        merged = { ...event, data: { ...event.data } };
      }
    }

    if (merged) result.push(merged);
  }

  return result.sort((a, b) => a.timestamp - b.timestamp);
}

/**
 * 合并动画推进事件
 * 同一动画只保留关键节点
 */
export function mergeAnimationProgress(events: SemanticEvent[]): SemanticEvent[] {
  const result: SemanticEvent[] = [];
  const animBuckets = new Map<string, SemanticEvent[]>(); // animation name -> events

  for (const event of events) {
    if (event.type !== 'animation_progressed') {
      result.push(event);
      continue;
    }
    const key = `${event.selector}:${event.data.name ?? 'unknown'}`;
    if (!animBuckets.has(key)) animBuckets.set(key, []);
    animBuckets.get(key)!.push(event);
  }

  for (const [, group] of animBuckets) {
    if (group.length <= 4) {
      result.push(...group);
      continue;
    }

    // 按进度排序，取关键节点
    group.sort((a, b) => (a.data.progress as number ?? 0) - (b.data.progress as number ?? 0));
    const duration = (group[group.length - 1].timestamp - group[0].timestamp) || 1;

    for (const kp of ANIMATION_KEY_POINTS) {
      const targetIdx = Math.min(Math.floor(kp * group.length), group.length - 1);
      result.push(group[targetIdx]);
    }
  }

  return result.sort((a, b) => a.timestamp - b.timestamp);
}

/**
 * 过滤非 focus 节点的事件
 * 精确匹配 — 后代元素的选择器已通过 expandRelations 加入 focusSelectors
 */
export function filterByFocus(events: SemanticEvent[], focusSelectors: Set<string>): SemanticEvent[] {
  if (focusSelectors.size === 0) return events;
  return events.filter(event =>
    !event.selector || focusSelectors.has(event.selector)
  );
}

/**
 * 移除无变化的事件
 */
export function removeNoChange(events: SemanticEvent[]): SemanticEvent[] {
  return events.filter(event => {
    if (event.type === 'style_changed') {
      const from = event.data.fromValues as Record<string, string> | undefined;
      const to = event.data.toValues as Record<string, string> | undefined;
      if (from && to && JSON.stringify(from) === JSON.stringify(to)) return false;
    }
    return true;
  });
}

/**
 * 完整的 delta 合并管线
 */
export function compileDelta(
  rawEvents: SemanticEvent[],
  focusSelectors: Set<string>,
): SemanticEvent[] {
  log.debug('编译 delta: %d 条原始事件', rawEvents.length);

  let events = [...rawEvents];
  events = filterByFocus(events, focusSelectors);
  events = mergeStyleChanges(events);
  events = mergeAnimationProgress(events);
  events = removeNoChange(events);

  log.debug('编译完成: %d 条语义事件', events.length);
  return events;
}
