/**
 * CDP Log 域日志收集
 */
import type { CDPSession } from 'playwright';
import { createModuleLogger } from '../utils/logger.js';

const log = createModuleLogger('cdp-log');

export interface LogEntry {
  source: string;
  level: string;
  text: string;
  timestamp: number;
  url?: string;
  lineNumber?: number;
}

/**
 * 启用 Log 域并收集浏览器日志
 */
export async function startLogCollection(
  cdpSession: CDPSession,
  onEntry?: (entry: LogEntry) => void,
): Promise<void> {
  await cdpSession.send('Log.enable');

  cdpSession.on('Log.entryAdded', (event: any) => {
    const entry: LogEntry = {
      source: event.entry?.source ?? 'unknown',
      level: event.entry?.level ?? 'info',
      text: event.entry?.text ?? '',
      timestamp: event.entry?.timestamp ?? Date.now(),
      url: event.entry?.url,
      lineNumber: event.entry?.lineNumber,
    };

    if (entry.level === 'error' || entry.level === 'warning') {
      log.debug('[%s] %s', entry.level, entry.text);
    }

    onEntry?.(entry);
  });

  log.info('Log 收集已启动');
}

/**
 * 停止 Log 收集
 */
export async function stopLogCollection(cdpSession: CDPSession): Promise<void> {
  try {
    await cdpSession.send('Log.disable');
  } catch { /* 忽略 */ }
  log.info('Log 收集已停止');
}
