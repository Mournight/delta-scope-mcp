/**
 * CDP PerformanceTimeline 监听（LayoutShift）
 */
import type { CDPSession } from 'playwright';
import { createModuleLogger } from '../utils/logger.js';

const log = createModuleLogger('cdp-perf');

export interface LayoutShiftEntry {
  value: number;
  hadRecentInput: boolean;
  timestamp: number;
}

/**
 * 启用 Performance 事件监听
 */
export async function startPerformanceMonitoring(
  cdpSession: CDPSession,
  onLayoutShift?: (entry: LayoutShiftEntry) => void,
): Promise<void> {
  await cdpSession.send('Performance.enable', { timeDomain: 'timeTicks' });

  cdpSession.on('Performance.metrics', (event: any) => {
    log.debug('Performance metrics: %o', event?.metrics?.map((m: any) => m.name));
  });

  // 监听 layout-shift 通过事件
  if (onLayoutShift) {
    try {
      await cdpSession.send('Runtime.enable');
      await cdpSession.send('Runtime.evaluate', {
        expression: `
          new PerformanceObserver(list => {
            for (const entry of list.getEntries()) {
              if (entry.entryType === 'layout-shift') {
                window.__deltaScopeBridge?.(JSON.stringify({
                  channel: 'cdp/layout-shift',
                  data: { value: entry.value, hadRecentInput: entry.hadRecentInput, startTime: entry.startTime },
                  ts: Date.now()
                }));
              }
            }
          }).observe({ type: 'layout-shift', buffered: true });
        `,
      });
    } catch (error) {
      log.warn('LayoutShift 监听设置失败: %s', error instanceof Error ? error.message : String(error));
    }
  }

  log.info('Performance 监控已启动');
}

/**
 * 停止 Performance 监控
 */
export async function stopPerformanceMonitoring(cdpSession: CDPSession): Promise<void> {
  try {
    await cdpSession.send('Performance.disable');
  } catch { /* 忽略 */ }
  log.info('Performance 监控已停止');
}
