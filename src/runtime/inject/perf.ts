/**
 * PerformanceObserver 采样（longtask / layout-shift）
 */
import { sendToHost } from './bridge.js';

let observer: PerformanceObserver | null = null;

/**
 * 启动 PerformanceObserver
 */
export function startPerfObserver(): void {
  if (observer) return;

  try {
    observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.entryType === 'longtask') {
          sendToHost('perf/longtask', {
            name: entry.name,
            duration: entry.duration,
            startTime: entry.startTime,
          });
        } else if (entry.entryType === 'layout-shift') {
          const ls = entry as PerformanceEntry & { value: number; hadRecentInput: boolean };
          sendToHost('perf/layout-shift', {
            value: ls.value,
            hadRecentInput: ls.hadRecentInput,
            startTime: entry.startTime,
          });
        }
      }
    });

    // 尝试观察 longtask 和 layout-shift
    try { observer.observe({ type: 'longtask', buffered: true }); } catch { /* 不支持则跳过 */ }
    try { observer.observe({ type: 'layout-shift', buffered: true }); } catch { /* 不支持则跳过 */ }

    sendToHost('perf/started', {});
  } catch (error) {
    sendToHost('perf/error', { message: error instanceof Error ? error.message : String(error) });
  }
}

/**
 * 停止 PerformanceObserver
 */
export function stopPerfObserver(): void {
  if (observer) {
    observer.disconnect();
    observer = null;
    sendToHost('perf/stopped', {});
  }
}
