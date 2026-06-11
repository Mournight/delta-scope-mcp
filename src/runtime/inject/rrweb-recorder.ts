/**
 * rrweb record 封装（L0 全量 DOM 增量流）
 * 注入到浏览器端运行，通过 bridge 传回事件
 */
import { sendToHost } from './bridge.js';

let stopFn: (() => void) | null = null;

/** 从 DOM 元素生成稳定的 CSS 选择器 */
function buildSelector(el: HTMLElement): string {
  const testId = el.getAttribute('data-testid');
  if (testId) return `[data-testid="${testId}"]`;
  if (el.id) return `#${el.id}`;
  const tag = el.tagName.toLowerCase();
  const parent = el.parentElement;
  if (!parent) return tag;
  const siblings = Array.from(parent.children).filter(c => c.tagName === el.tagName);
  if (siblings.length === 1) return tag;
  const idx = siblings.indexOf(el) + 1;
  return `${tag}:nth-of-type(${idx})`;
}

/**
 * 启动 rrweb 录制
 * @param scrollThrottleMs 滚动事件节流间隔(ms)，默认 100
 */
export async function startRrwebRecording(scrollThrottleMs: number = 100): Promise<void> {
  if (stopFn) {
    sendToHost('rrweb/started', { status: 'already-recording' });
    return;
  }

  try {
    // rrweb v1 的 record 函数
    const rrweb = await import('rrweb');
    const record = rrweb.record || rrweb.default?.record;
    const mirror = rrweb.mirror || rrweb.default?.mirror;

    if (!record) {
      sendToHost('rrweb/error', { message: 'rrweb record 函数未找到' });
      return;
    }

    stopFn = record({
      sampling: {
        scroll: scrollThrottleMs,
      },
      emit(event) {
        // 为滚动事件补充 selector 信息
        if (event.type === 3 && event.data?.source === 3 && mirror) {
          const nodeId = (event.data as any).id;
          if (nodeId != null) {
            try {
              const node = mirror.getNode(nodeId);
              if (node) {
                if (node instanceof HTMLElement) {
                  (event.data as any).selector = buildSelector(node);
                } else if (node === document || node === document.documentElement) {
                  (event.data as any).selector = 'html';
                }
              }
            } catch { /* mirror 可能未注册该 node */ }
          }
        }

        // 为 Mutation 事件补充 selector（取第一个变更节点的 selector）
        if (event.type === 3 && event.data?.source === 0 && mirror) {
          const d = event.data as any;
          const firstNode = d.adds?.[0]?.node || d.removes?.[0] || d.attributes?.[0] || d.texts?.[0];
          const nodeId = firstNode?.id ?? firstNode?.nodeId;
          if (nodeId != null) {
            try {
              const node = mirror.getNode(nodeId);
              if (node instanceof HTMLElement) {
                d.selector = buildSelector(node);
              }
            } catch { /* ignore */ }
          }
        }

        sendToHost('rrweb/event', event);
      },
    }) as unknown as (() => void) | null;

    sendToHost('rrweb/started', { status: 'ok' });
  } catch (error) {
    sendToHost('rrweb/error', { message: error instanceof Error ? error.message : String(error) });
  }
}

/** 停止 rrweb 录制 */
export function stopRrwebRecording(): void {
  if (stopFn) {
    stopFn();
    stopFn = null;
    sendToHost('rrweb/stopped', { status: 'ok' });
  }
}
