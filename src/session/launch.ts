/**
 * isolated 模式：chromium.launch() 启动独立浏览器实例
 */
import { chromium } from 'playwright';
import type { Browser, BrowserContext, Page } from 'playwright';
import { createModuleLogger } from '../utils/logger.js';

const log = createModuleLogger('launch');

export interface LaunchResult {
  browser: Browser;
  context: BrowserContext;
  page: Page;
}

/**
 * 启动 isolated 模式的 Chromium 浏览器
 * @param headless 是否无头模式
 */
export async function launchIsolated(headless: boolean = true): Promise<LaunchResult> {
  log.info('启动 isolated 模式 Chromium, headless=%s', headless);

  const browser = await chromium.launch({
    headless,
    args: [
      '--disable-gpu',
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
    ],
  });

  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    ignoreHTTPSErrors: true,
  });

  const page = await context.newPage();

  log.info('Chromium 启动成功, browser=%s', browser.version());
  return { browser, context, page };
}
