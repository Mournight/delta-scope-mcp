/**
 * CDP Tracing 域（仅 L2 深挖时启用，默认不开）
 */
import type { CDPSession } from 'playwright';
import { createModuleLogger } from '../utils/logger.js';

const log = createModuleLogger('cdp-trace');

/**
 * 启动 Tracing（仅 L2 诊断时使用）
 */
export async function startTracing(cdpSession: CDPSession): Promise<void> {
  try {
    await cdpSession.send('Tracing.start', {
      traceConfig: {
        includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline'],
      },
    });
    log.info('Tracing 已启动');
  } catch (error) {
    log.warn('Tracing 启动失败: %s', error instanceof Error ? error.message : String(error));
  }
}

/**
 * 停止 Tracing
 */
export async function stopTracing(cdpSession: CDPSession): Promise<void> {
  try {
    await cdpSession.send('Tracing.end');
    log.info('Tracing 已停止');
  } catch { /* 忽略 */ }
}
