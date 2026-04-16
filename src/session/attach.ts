/**
 * attached 模式：connectOverCDP() 附着已有 Chromium 实例
 */
import { chromium } from 'playwright';
import type { Browser, BrowserContext, Page } from 'playwright';
import { createModuleLogger } from '../utils/logger.js';

const log = createModuleLogger('attach');

export interface AttachResult {
  browser: Browser;
  context: BrowserContext;
  page: Page;
}

/**
 * 附着到已有的 Chromium 实例（通过 CDP 端点）
 * @param endpointURL CDP 端点 URL，如 http://localhost:9222
 */
export async function attachToExisting(endpointURL: string): Promise<AttachResult> {
  log.info('附着到已有 Chromium: %s', endpointURL);

  const browser = await chromium.connectOverCDP(endpointURL);
  const contexts = browser.contexts();

  if (contexts.length === 0) {
    throw new Error(`CDP 连接成功但无可用 context，endpoint: ${endpointURL}`);
  }

  const context = contexts[0];
  const pages = context.pages();

  let page: Page;
  if (pages.length > 0) {
    page = pages[0];
    log.info('使用已有 page: %s', page.url());
  } else {
    page = await context.newPage();
    log.info('创建新 page');
  }

  return { browser, context, page };
}
