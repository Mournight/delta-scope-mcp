/**
 * rrweb record 封装（L0 全量 DOM 增量流）
 * 注入到浏览器端运行，通过 bridge 传回事件
 */
import { sendToHost } from './bridge.js';

let stopFn: (() => void) | null = null;

/**
 * 启动 rrweb 录制
 * 使用动态 import 加载 rrweb
 */
export async function startRrwebRecording(): Promise<void> {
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

    stopFn = record({
      emit(event) {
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
