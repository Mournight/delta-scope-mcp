/**
 * Modal 交互端到端测试
 * 测试打开弹窗 → 确认 → Toast 出现 的完整交互链
 */
import { describe, it, expect } from 'vitest';
import { resolve } from 'node:path';

const DEMO_HTML = resolve(import.meta.dirname ?? __dirname, '../fixtures/demo-app/complex.html');

const skipIfNoBrowser = process.env.SKIP_BROWSER_TESTS === '1';

describe.skipIf(skipIfNoBrowser)('Modal 交互 e2e', () => {
  let sessionId: string;
  let page: any;

  it('应创建会话并打开页面', async () => {
    const { sessionManager } = await import('../../src/session/session-manager.js');
    const session = await sessionManager.create(true);
    sessionId = session.id;
    page = session.page;

    await page.goto('file:///' + DEMO_HTML.replace(/\\/g, '/'), { waitUntil: 'domcontentloaded' });
  });

  it('应打开 modal', async () => {
    await page.click('[data-testid="open-modal-btn"]');
    await page.waitForSelector('[data-testid="modal-overlay"].active', { timeout: 3000 });

    const isVisible = await page.locator('[data-testid="modal"]').isVisible();
    expect(isVisible).toBe(true);
  });

  it('应确认 modal 并看到 toast', async () => {
    await page.click('[data-testid="modal-confirm"]');
    // overlay 使用 opacity/pointer-events 过渡，等待 active class 移除
    await page.waitForSelector('[data-testid="modal-overlay"]:not(.active)', { timeout: 3000 });

    // Toast 应出现
    const toast = await page.waitForSelector('.toast.toast-success', { timeout: 3000 });
    expect(toast).not.toBeNull();
  });

  it('应关闭会话', async () => {
    const { sessionManager } = await import('../../src/session/session-manager.js');
    await sessionManager.close(sessionId);
  });
});
