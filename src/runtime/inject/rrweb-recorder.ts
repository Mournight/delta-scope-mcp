/**
 * rrweb record 封装（L0 全量 DOM 增量流）
 * 注入到浏览器端运行，通过 bridge 传回事件
 */
import { sendToHost } from './bridge.js';
import { buildCssSelector } from './css-selector.js';

let stopFn: (() => void) | null = null;

type MirrorLike = {
  getNode(id: number): Node | null;
};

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

    if (!record) {
      sendToHost('rrweb/error', { message: 'rrweb record 函数未找到' });
      return;
    }

    // rrweb 1.x 的顶层 mirror 只是兼容代理，调用其方法会在页面控制台持续报弃用警告。
    // 录制函数自身暴露的 mirror 才是当前录制器使用的真实镜像。
    const mirror = (record as typeof record & { mirror?: MirrorLike }).mirror ?? null;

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
                const element = node instanceof Element ? node : node.parentElement;
                if (element) {
                  (event.data as any).selector = buildCssSelector(element);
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
              const element = node instanceof Element ? node : node.parentElement;
              if (element) {
                d.selector = buildCssSelector(element);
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
