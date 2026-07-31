/**
 * Delta 计算与合并规则
 * - 同节点相邻 50ms 内连续 style 变化 → 合并为一条（取首末值）
 * - 同一 batch mutation → 合并
 * - 同一段动画推进 → 取关键节点，并保留方向突变与采样间隔异常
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
const MAX_UNCOMPRESSED_ANIMATION_EVENTS = 12;

/**
 * 合并连续的 style 变化事件
 * 同节点 50ms 内的 style 变化合并为一条
 */
export function mergeStyleChanges(events: SemanticEvent[]): SemanticEvent[] {
  return mergeContinuousChanges(events, 'style_changed');
}

/** 合并同一节点相邻的几何变化，保留首末 rect。 */
export function mergeRectChanges(events: SemanticEvent[]): SemanticEvent[] {
  return mergeContinuousChanges(events, 'rect_changed');
}

/** 合并同一节点短时间内的文本重复更新，保留首尾值。 */
export function mergeTextChanges(events: SemanticEvent[]): SemanticEvent[] {
  if (events.length <= 1) return events;

  const result: SemanticEvent[] = [];
  const buckets = new Map<string, SemanticEvent[]>();
  for (const event of events) {
    if (event.type !== 'text_changed') {
      result.push(event);
      continue;
    }
    const identity = textEventIdentity(event);
    const key = `${event.selector ?? '<none>'}\u0000${identity.nodeKey}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(event);
  }

  for (const group of buckets.values()) {
    const ordered = [...group].sort((a, b) => a.timestamp - b.timestamp);
    let merged: SemanticEvent | null = null;
    let lastTimestamp = 0;
    let lastValue: string | undefined;

    for (const event of ordered) {
      const current = textEventIdentity(event);
      if (!merged) {
        merged = { ...event, data: { ...event.data } };
        lastTimestamp = event.timestamp;
        lastValue = current.value;
        continue;
      }

      // 同一值的 textContent 重写没有可见语义，直接丢弃重复样本。
      if (current.value !== undefined && current.value === lastValue) {
        lastTimestamp = event.timestamp;
        continue;
      }

      if (event.timestamp - lastTimestamp <= MERGE_WINDOW_MS &&
        current.value !== undefined && lastValue !== undefined) {
        merged.data = {
          ...merged.data,
          from: merged.data.from ?? lastValue,
          to: current.value,
          value: current.value,
          endTime: event.timestamp,
        };
        lastTimestamp = event.timestamp;
        lastValue = current.value;
        continue;
      }

      result.push(merged);
      merged = { ...event, data: { ...event.data } };
      lastTimestamp = event.timestamp;
      lastValue = current.value;
    }

    if (merged) result.push(merged);
  }

  return result.sort((a, b) => a.timestamp - b.timestamp);
}

function textEventIdentity(event: SemanticEvent): { nodeKey: string; value?: string } {
  const data = event.data as Record<string, unknown>;
  const changes = Array.isArray(data.changes) ? data.changes as Array<Record<string, unknown>> : [];
  const texts = Array.isArray(data.texts) ? data.texts as Array<Record<string, unknown>> : [];
  const first = changes[0] ?? texts[0];
  const value = typeof data.value === 'string'
    ? data.value
    : typeof data.to === 'string'
      ? data.to
      : typeof first?.value === 'string' ? first.value : undefined;
  const nodeKey = String(data.parentId ?? first?.parentId ?? data.nodeId ?? first?.nodeId ?? '<text>');
  return { nodeKey, value };
}

function mergeContinuousChanges(
  events: SemanticEvent[],
  eventType: 'style_changed' | 'rect_changed',
): SemanticEvent[] {
  if (events.length <= 1) return events;

  const result: SemanticEvent[] = [];
  const buckets = new Map<string, SemanticEvent[]>(); // selector -> events

  // 按选择器分组
  for (const event of events) {
    if (event.type !== eventType || !event.selector) {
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
    let lastTimestamp = 0;

    for (const event of group) {
      if (!merged) {
        merged = { ...event, data: { ...event.data } };
        lastTimestamp = event.timestamp;
        continue;
      }

      const gap = event.timestamp - lastTimestamp;
      if (gap <= MERGE_WINDOW_MS) {
        // 合并：保留首值与末值，避免把中间帧完整复制进上下文。
        merged.data = mergeChangeData(merged.data, event.data);
        merged.data.endTime = event.timestamp;
        lastTimestamp = event.timestamp;
      } else {
        result.push(merged);
        merged = { ...event, data: { ...event.data } };
        lastTimestamp = event.timestamp;
      }
    }

    if (merged) result.push(merged);
  }

  return result.sort((a, b) => a.timestamp - b.timestamp);
}

function mergeChangeData(
  first: Record<string, unknown>,
  last: Record<string, unknown>,
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...first };

  if ('from' in first) merged.from = first.from;
  if ('to' in last) merged.to = last.to;
  if ('toValues' in last) merged.toValues = last.toValues;
  if ('fromValues' in first) merged.fromValues = first.fromValues;

  const firstChanges = first.changes as Record<string, { from?: unknown; to?: unknown }> | undefined;
  const lastChanges = last.changes as Record<string, { from?: unknown; to?: unknown }> | undefined;
  if (firstChanges || lastChanges) {
    const changes: Record<string, { from?: unknown; to?: unknown }> = {};
    for (const [key, change] of Object.entries(firstChanges ?? {})) {
      changes[key] = { ...change };
    }
    for (const [key, change] of Object.entries(lastChanges ?? {})) {
      changes[key] = changes[key]
        ? { from: changes[key].from, to: change.to }
        : { ...change };
    }
    merged.changes = changes;
  }

  for (const [key, value] of Object.entries(last)) {
    if (key !== 'from' && key !== 'to' && key !== 'fromValues' && key !== 'toValues' && key !== 'changes') {
      merged[key] = value;
    }
  }
  return merged;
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
    const ordered = [...group].sort((a, b) => a.timestamp - b.timestamp);
    for (const segment of splitAnimationSegments(ordered)) {
      if (segment.length <= MAX_UNCOMPRESSED_ANIMATION_EVENTS) {
        result.push(...segment);
        continue;
      }

      const selected = new Set<number>([0, segment.length - 1]);
      for (const keyPoint of ANIMATION_KEY_POINTS) {
        selected.add(Math.round(keyPoint * (segment.length - 1)));
      }

      // 保留动画方向反转和采样停顿，避免关键帧压缩掩盖卡顿或回弹。
      const progress = segment.map(animationProgress);
      let previousDirection = 0;
      const gaps = segment.slice(1).map((event, index) => event.timestamp - segment[index].timestamp);
      const sortedGaps = [...gaps].sort((a, b) => a - b);
      const medianGap = sortedGaps[Math.floor(sortedGaps.length / 2)] ?? 0;
      for (let index = 1; index < progress.length; index += 1) {
        const previous = progress[index - 1];
        const current = progress[index];
        if (previous !== null && current !== null && current !== previous) {
          const direction = Math.sign(current - previous);
          if (previousDirection !== 0 && direction !== previousDirection) {
            selected.add(index - 1);
            selected.add(index);
          }
          previousDirection = direction;
        }
        if (medianGap > 0 && gaps[index - 1] > medianGap * 2) {
          selected.add(index - 1);
          selected.add(index);
        }
      }

      for (const index of [...selected].sort((a, b) => a - b)) {
        result.push(segment[index]);
      }
    }
  }

  return result.sort((a, b) => a.timestamp - b.timestamp);
}

function splitAnimationSegments(events: SemanticEvent[]): SemanticEvent[][] {
  if (events.length <= 1) return [events];

  const segments: SemanticEvent[][] = [];
  let current: SemanticEvent[] = [events[0]];
  for (let index = 1; index < events.length; index += 1) {
    const previous = events[index - 1];
    const event = events[index];
    const duration = Number(previous.data.duration);
    const maxGap = Number.isFinite(duration) && duration > 0
      ? Math.max(500, duration * 1.5)
      : 2000;
    const timeGap = event.timestamp - previous.timestamp;
    const previousTime = Number(previous.data.currentTime);
    const currentTime = Number(event.data.currentTime);
    const restarted = Number.isFinite(previousTime) && Number.isFinite(currentTime) && currentTime + 1 < previousTime;

    if (timeGap > maxGap || restarted) {
      segments.push(current);
      current = [event];
    } else {
      current.push(event);
    }
  }
  segments.push(current);
  return segments;
}

function animationProgress(event: SemanticEvent): number | null {
  const explicit = Number(event.data.progress);
  if (Number.isFinite(explicit)) return explicit;

  const currentTime = Number(event.data.currentTime);
  const duration = Number(event.data.duration);
  if (!Number.isFinite(currentTime) || !Number.isFinite(duration) || duration <= 0) return null;
  return Math.max(0, Math.min(1, currentTime / duration));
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
    if (event.type === 'style_changed' || event.type === 'rect_changed') {
      const from = event.data.fromValues as Record<string, string> | undefined;
      const to = event.data.toValues as Record<string, string> | undefined;
      if (from && to && sameValue(from, to)) return false;

      if ('from' in event.data && 'to' in event.data && sameValue(event.data.from, event.data.to)) {
        return false;
      }

      const changes = event.data.changes as Record<string, { from?: unknown; to?: unknown }> | undefined;
      if (changes && Object.keys(changes).length > 0 &&
        Object.values(changes).every(change => sameValue(change.from, change.to))) {
        return false;
      }
    }
    return true;
  });
}

function sameValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (typeof left !== 'object' || left === null || typeof right !== 'object' || right === null) return false;
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
    return left.every((value, index) => sameValue(value, right[index]));
  }

  const leftRecord = left as Record<string, unknown>;
  const rightRecord = right as Record<string, unknown>;
  const leftKeys = Object.keys(leftRecord).sort();
  const rightKeys = Object.keys(rightRecord).sort();
  return leftKeys.length === rightKeys.length &&
    leftKeys.every((key, index) => key === rightKeys[index] && sameValue(leftRecord[key], rightRecord[key]));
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
  events = mergeRectChanges(events);
  events = mergeTextChanges(events);
  events = mergeAnimationProgress(events);
  events = removeNoChange(events);

  log.debug('编译完成: %d 条语义事件', events.length);
  return events;
}
