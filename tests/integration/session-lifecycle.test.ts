/**
 * 会话生命周期集成测试
 * 测试 session_create → page_open → page_map → session_close 完整流程
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { resolve } from 'node:path';
import { sessionManager } from '../../src/session/session-manager.js';

const DEMO_HTML = resolve(import.meta.dirname ?? __dirname, '../fixtures/demo-app/complex.html');

// 跳过无 Playwright 环境的情况
const skipIfNoBrowser = process.env.SKIP_BROWSER_TESTS === '1';

describe.skipIf(skipIfNoBrowser)('会话生命周期', () => {
  let sessionId: string;

  it('应创建 isolated 会话', async () => {
    const session = await sessionManager.create(true);
    sessionId = session.id;
    expect(session.id).toMatch(/^sess_/);
    expect(session.mode).toBe('isolated');
    expect(session.status).toBe('active');
  });

  it('应打开页面', async () => {
    const session = sessionManager.get(sessionId);
    expect(session).toBeDefined();

    await session!.page.goto('file:///' + DEMO_HTML.replace(/\\/g, '/'), { waitUntil: 'domcontentloaded' });
    const title = await session!.page.title();
    expect(title).toContain('DeltaScope');
  });

  it('应生成页面图谱', async () => {
    const session = sessionManager.get(sessionId);
    const { generatePageMap } = await import('../../src/map/page-map.js');
    const pageMap = await generatePageMap(session!.page);

    expect(pageMap.title).toContain('DeltaScope');
    expect(pageMap.interactives.length).toBeGreaterThan(0);
    expect(pageMap.landmarks.length).toBeGreaterThan(0);
    expect(pageMap.selectorHints.length).toBeGreaterThan(0);
  });

  it('应搜索元素', async () => {
    const session = sessionManager.get(sessionId);
    const { searchElements } = await import('../../src/map/selector-engine.js');

    const results = await searchElements(session!.page, 'selector', '[data-testid="open-modal-btn"]');
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].visible).toBe(true);
  });

  it('应检查元素详情', async () => {
    const session = sessionManager.get(sessionId);
    const el = session!.page.locator('[data-testid="open-modal-btn"]').first();
    const count = await session!.page.locator('[data-testid="open-modal-btn"]').count();
    expect(count).toBeGreaterThan(0);

    const visible = await el.isVisible();
    expect(visible).toBe(true);
  });

  it('应关闭会话', async () => {
    const result = await sessionManager.close(sessionId);
    expect(result).toBe(true);
    expect(sessionManager.get(sessionId)).toBeUndefined();
  });
});
