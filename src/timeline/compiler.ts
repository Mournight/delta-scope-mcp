/**
 * 语义 delta 编译器主引擎
 * 输入：多源原始采集数据
 * 输出：编译后的语义事件时间线
 */
import type { RawEvent, SemanticEvent, SemanticEventType, TimelineWindow, Anomaly } from './model.js';
import { compileDelta } from './delta.js';
import { generateEventId } from '../utils/ids.js';
import { createModuleLogger } from '../utils/logger.js';

const log = createModuleLogger('compiler');

/**
 * 将原始事件映射为语义事件
 */
function mapToSemantic(raw: RawEvent): SemanticEvent | SemanticEvent[] | null {
  const base = {
    id: raw.id || generateEventId(),
    timestamp: raw.timestamp,
    selector: (raw.data as any)?.selector ?? null,
  };

  switch (raw.source) {
    case 'rrweb':
      return mapRrwebEvent(raw, base);
    case 'focus-observer':
      return mapFocusEvent(raw, base);
    case 'animation':
      return mapAnimationEvent(raw, base);
    case 'perf':
      return mapPerfEvent(raw, base);
    case 'action':
      return mapActionEvent(raw, base);
    default:
      return null;
  }
}

function mapRrwebEvent(raw: RawEvent, base: { id: string; timestamp: number; selector: string | null }): SemanticEvent | SemanticEvent[] | null {
  // rrweb 事件 data 结构: { type: EventType, data: { source: IncrementalSource, ... } }
  // 内层 data 才是增量快照的实际数据
  const outer = raw.data as any;
  const inner = outer?.data ?? outer;
  const rrwebType = inner?.source ?? outer?.source ?? outer?.type ?? raw.type;

  // 如果 rrweb 事件自带 selector（如滚动事件），优先使用
  if (inner?.selector && !base.selector) {
    base = { ...base, selector: inner.selector };
  }

  // rrweb 增量事件类型映射
  switch (rrwebType) {
    case 0: { // IncrementalSource.Mutation
      const adds = inner.adds ?? [];
      const removes = inner.removes ?? [];
      const texts = inner.texts ?? [];
      const attrs = inner.attributes ?? [];
      const total = adds.length + removes.length + texts.length + attrs.length;
      if (total === 0) return null; // 过滤空 mutation

      const events: SemanticEvent[] = [];

      // textContent 赋值通常表现为同一父节点下的文本节点 remove + add。
      // 将它还原成文本变化，避免把每帧的文本重建误报成 DOM 生命周期变化。
      const textAdds = adds.filter((add: any) => add?.node?.type === 3);
      const pairedTextAdds = textAdds.filter((add: any) =>
        removes.some((remove: any) => remove?.parentId === add?.parentId),
      );
      if (pairedTextAdds.length > 0) {
        events.push({
          ...base,
          type: 'text_changed',
          data: {
            count: pairedTextAdds.length,
            changes: pairedTextAdds.map((add: any) => {
              const replaced = removes.find((remove: any) => remove?.parentId === add?.parentId);
              return {
                parentId: add.parentId,
                nodeId: add.node?.id,
                replacedNodeId: replaced?.id,
                value: String(add.node?.textContent ?? '').slice(0, 200),
              };
            }),
          },
        });
      }

      const pairedAddIds = new Set(pairedTextAdds.map((add: any) => add?.node?.id));
      const pairedRemoveIds = new Set(
        pairedTextAdds
          .map((add: any) => removes.find((remove: any) => remove?.parentId === add?.parentId)?.id)
          .filter((id: unknown): id is number => typeof id === 'number'),
      );
      const remainingAdds = adds.filter((add: any) => !pairedAddIds.has(add?.node?.id));
      const remainingRemoves = removes.filter((remove: any) => !pairedRemoveIds.has(remove?.id));

      if (remainingAdds.length > 0) {
        events.push({ ...base, type: 'node_mounted', data: { count: remainingAdds.length, adds: remainingAdds.map((a: any) => ({ parentId: a.parentId, nodeId: a.node?.id })) } });
      }
      if (remainingRemoves.length > 0) {
        events.push({ ...base, type: 'node_unmounted', data: { count: remainingRemoves.length, removes: remainingRemoves.map((r: any) => ({ parentId: r.parentId, nodeId: r.id })) } });
      }
      if (texts.length > 0) {
        events.push({ ...base, type: 'text_changed', data: { count: texts.length, texts: texts.map((t: any) => ({ nodeId: t.id, value: String(t.value ?? '').slice(0, 200) })) } });
      }
      if (attrs.length > 0) {
        const cleanAttrs = attrs.map((a: any) => {
          const attributes = a.attributes && typeof a.attributes === 'object'
            ? Object.fromEntries(Object.entries(a.attributes).map(([key, value]) => [
              key,
              typeof value === 'string' ? value.slice(0, 200) : value,
            ]))
            : {};
          const entry: Record<string, unknown> = { nodeId: a.id, attributes };
          return entry;
        });
        events.push({ ...base, type: 'style_changed', data: { count: attrs.length, attributes: cleanAttrs } });
      }
      return events;
    }
    case 1: // MouseMove
      return null; // 忽略鼠标移动
    case 2: // MouseInteraction
      return null; // 忽略鼠标交互
    case 3: // Scroll
      return { ...base, type: 'scroll_changed', data: { x: inner.x, y: inner.y } };
    case 4: // ViewportResize
      return { ...base, type: 'rect_changed', data: { from: null, to: { width: inner.width, height: inner.height }, isViewport: true } };
    case 5: // Input
      return { ...base, type: 'text_changed', data: { value: inner.text } };
    case 6: // TouchMove
      return null;
    default:
      return null;
  }
}

function mapFocusEvent(raw: RawEvent, base: { id: string; timestamp: number; selector: string | null }): SemanticEvent | SemanticEvent[] | null {
  const data = raw.data as any;
  const changes = data?.changes as Record<string, { from: string; to: string }> | undefined;

  if (!changes || Object.keys(changes).length === 0) return null;

  const mapped: SemanticEvent[] = [];
  if ('visibility' in changes) {
    mapped.push({ ...base, type: 'visibility_changed', data: { from: changes.visibility.from, to: changes.visibility.to } });
  }
  if ('rect' in changes) {
    mapped.push({ ...base, type: 'rect_changed', data: { from: changes.rect.from, to: changes.rect.to } });
  }

  const styleChanges = Object.fromEntries(
    Object.entries(changes).filter(([key]) => key.startsWith('style.') || key === 'animation'),
  );
  if (Object.keys(styleChanges).length > 0) {
    mapped.push({ ...base, type: 'style_changed', data: { changes: styleChanges } });
  }

  if (mapped.length === 0) return null;
  return mapped.length === 1 ? mapped[0] : mapped;
}

function mapAnimationEvent(raw: RawEvent, base: { id: string; timestamp: number; selector: string | null }): SemanticEvent | null {
  const data = raw.data as any;
  const anim = data?.animations?.[0];
  if (!anim) return null;

  const state = anim.playState as string;
  const currentTime = typeof anim.currentTime === 'number' ? anim.currentTime : 0;
  const duration = typeof anim.duration === 'number' ? anim.duration : 0;
  const progress = typeof anim.progress === 'number'
    ? Math.max(0, Math.min(1, anim.progress))
    : duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : null;
  let type: SemanticEventType;
  switch (state) {
    case 'running':
      type = currentTime <= 1 ? 'animation_started' : 'animation_progressed';
      break;
    case 'finished':
    case 'idle':
      type = 'animation_finished';
      break;
    default:
      type = 'animation_progressed';
  }

  return {
    ...base,
    selector: anim.targetSelector ?? base.selector,
    type,
    data: {
      name: anim.name,
      currentTime,
      duration,
      delay: typeof anim.delay === 'number' ? anim.delay : 0,
      progress,
      currentIteration: typeof anim.currentIteration === 'number' ? anim.currentIteration : null,
    },
  };
}

function mapPerfEvent(raw: RawEvent, base: { id: string; timestamp: number; selector: string | null }): SemanticEvent | null {
  const data = raw.data as any;

  if (raw.type === 'longtask' || data?.duration !== undefined) {
    return { ...base, type: 'longtask_detected', data: { duration: data.duration, name: data.name } };
  }
  if (raw.type === 'layout-shift' || data?.value !== undefined) {
    return { ...base, type: 'layout_shift_detected', data: { value: data.value, hadRecentInput: data.hadRecentInput } };
  }

  return null;
}

function mapActionEvent(raw: RawEvent, base: { id: string; timestamp: number; selector: string | null }): SemanticEvent | null {
  return { ...base, type: 'user_action', data: { action: raw.type, ...(raw.data as Record<string, unknown>) } };
}

/**
 * 编译时间窗的原始事件为语义事件
 */
export function compileWindow(
  window: TimelineWindow,
  focusSelectors: Set<string>,
): { semanticEvents: SemanticEvent[]; compactSummary: string } {
  log.info('编译时间窗 %s: %d 条原始事件', window.id, window.rawEvents.length);

  // 0. 展开批量事件（animation/batch → 多个 animation/sample）
  const expanded: RawEvent[] = [];
  for (const raw of window.rawEvents) {
    if (raw.source === 'animation' && raw.type === 'batch') {
      const data = raw.data as any;
      const samples = data?.samples ?? [];
      // 将批量数据拆分为单个 sample 事件
      for (const sample of samples) {
        expanded.push({
          ...raw,
          id: generateEventId(),
          timestamp: typeof sample?.sampledAt === 'number' && Number.isFinite(sample.sampledAt)
            ? sample.sampledAt
            : raw.timestamp,
          type: 'sample',
          data: { animations: [sample] },
        });
      }
    } else {
      expanded.push(raw);
    }
  }

  // 1. 映射原始事件为语义事件
  const mapped = expanded.flatMap(raw => {
    const event = mapToSemantic(raw);
    if (!event) return [];
    return Array.isArray(event) ? event : [event];
  });

  // 2. 通过 delta 合并管线
  const semanticEvents = compileDelta(mapped, focusSelectors);

  // 3. 生成 compact summary
  const compactSummary = generateCompactSummary(semanticEvents, window.startTime);

  log.info('编译完成: %d 条语义事件', semanticEvents.length);
  return { semanticEvents, compactSummary };
}

/**
 * 生成一行式 compact summary
 * 示例：0ms click→18ms panel mounted(hidden)→49ms h:0→82→96ms h:82→184→112ms layout-shift 0.067→246ms anim done→274ms stable
 */
function generateCompactSummary(events: SemanticEvent[], startTime: number): string {
  if (events.length === 0) return '(无变化)';

  const parts = events.slice(0, 20).map(e => {
    const offset = Math.round(e.timestamp - startTime);
    const short = e.type.replace(/_/g, ' ').replace('detected', '').replace('changed', '→').trim();
    const extra = e.selector ? `(${e.selector.slice(0, 30)})` : '';
    return `${offset}ms ${short}${extra}`;
  });

  return parts.join('→');
}
