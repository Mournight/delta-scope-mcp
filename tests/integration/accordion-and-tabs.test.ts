/**
 * Accordion + Tabs 交互测试
 */
import { describe, it, expect } from 'vitest';
import { resolve } from 'node:path';

const DEMO_HTML = resolve(import.meta.dirname ?? __dirname, '../fixtures/demo-app/complex.html');

const skipIfNoBrowser = process.env.SKIP_BROWSER_TESTS === '1';

describe.skipIf(skipIfNoBrowser)('Accordion + Tabs 交互', () => {
  let sessionId: string;
  let page: any;

  it('应创建会话并打开页面', async () => {
    const { sessionManager } = await import('../../src/session/session-manager.js');
    const session = await sessionManager.create(true);
    sessionId = session.id;
    page = session.page;

    await page.goto('file:///' + DEMO_HTML.replace(/\\/g, '/'), { waitUntil: 'domcontentloaded' });
  });

  it('应展开和折叠 accordion', async () => {
    // 点击第一个 accordion header
    await page.click('[data-testid="acc-header-1"]');
    const isOpen1 = await page.locator('[data-testid="acc-1"]').evaluate((el: Element) => el.classList.contains('open'));
    expect(isOpen1).toBe(true);

    // 点击第二个，第一个应关闭
    await page.click('[data-testid="acc-header-2"]');
    const isOpen2 = await page.locator('[data-testid="acc-2"]').evaluate((el: Element) => el.classList.contains('open'));
    expect(isOpen2).toBe(true);
  });

  it('应切换 tabs', async () => {
    await page.click('[data-testid="tab-2"]');
    const isActive2 = await page.locator('[data-testid="panel-2"]').evaluate((el: Element) => el.classList.contains('active'));
    expect(isActive2).toBe(true);

    await page.click('[data-testid="tab-3"]');
    const isActive3 = await page.locator('[data-testid="panel-3"]').evaluate((el: Element) => el.classList.contains('active'));
    expect(isActive3).toBe(true);
  });

  it('应关闭会话', async () => {
    const { sessionManager } = await import('../../src/session/session-manager.js');
    await sessionManager.close(sessionId);
  });
});
