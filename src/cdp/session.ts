/**
 * CDPSession 创建与管理
 */
import type { Page, CDPSession } from 'playwright';
import { createModuleLogger } from '../utils/logger.js';

const log = createModuleLogger('cdp-session');

/**
 * 为 page 创建 CDPSession
 */
export async function createCdpSession(page: Page): Promise<CDPSession> {
  const session = await page.context().newCDPSession(page);
  log.info('CDPSession 创建成功');
  return session;
}
