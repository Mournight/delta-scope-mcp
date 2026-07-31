/**
 * 聚焦 + 动作集成测试
 * 测试 focus_set → timeline_start → page_action → timeline_stop 流程
 */
import { describe, it, expect } from 'vitest';
import { resolve } from 'node:path';
import { focusSet, focusAdd, focusClear, focusPreview } from '../../src/map/focus-engine.js';

const DEMO_HTML = resolve(import.meta.dirname ?? __dirname, '../fixtures/demo-app/complex.html');

const skipIfNoBrowser = process.env.SKIP_BROWSER_TESTS === '1';

describe.skipIf(skipIfNoBrowser)('聚焦引擎', () => {
  let sessionId: string;
  let page: any;

  it('应创建会话并打开页面', async () => {
    const { sessionManager } = await import('../../src/session/session-manager.js');
    const session = await sessionManager.create(true);
    sessionId = session.id;
    page = session.page;

    await page.goto('file:///' + DEMO_HTML.replace(/\\/g, '/'), { waitUntil: 'domcontentloaded' });
  });

  it('应设置聚焦目标', async () => {
    const config = await focusSet(sessionId, page, [
      { mode: 'selector', selector: '[data-testid="open-modal-btn"]' },
    ]);
    expect(config.targets.length).toBe(1);
    expect(config.watchFields.length).toBeGreaterThan(0);
  });

  it('应追加聚焦目标', async () => {
    const config = await focusAdd(sessionId, page, [
      { mode: 'selector', selector: '[data-testid="card-1"]' },
    ]);
    expect(config).not.toBeNull();
    expect(config!.targets.length).toBe(2);
  });

  it('应预览聚焦范围', () => {
    const config = focusPreview(sessionId);
    expect(config).not.toBeNull();
    expect(config!.targets.length).toBe(2);
    expect(config!.expandedNodes.length).toBeGreaterThan(0);
  });

    it('SVG 根节点不应展开 defs 和全部绘图细节', async () => {
    const { sessionManager } = await import('../../src/session/session-manager.js');
    const svgSession = await sessionManager.create(true);

    try {
      await svgSession.page.setContent(`
        <main>
          <svg id="scene" viewBox="0 0 100 60">
            <defs>
              <linearGradient id="paint"><stop offset="0"/><stop offset="1"/></linearGradient>
            </defs>
            <g id="background"><rect width="100" height="60" fill="url(#paint)"/></g>
            <g id="subject"><path d="M0 0h20v20H0z"/></g>
            <text>状态</text>
          </svg>
        </main>
      `);

      const config = await focusSet(svgSession.id, svgSession.page, [
        { mode: 'selector', selector: '#scene' },
      ]);
      const selectors = config.expandedNodes
        .map(node => node.resolvedSelector)
        .filter((selector): selector is string => !!selector);

      expect(selectors.length).toBeLessThanOrEqual(5);
      expect(selectors.every(selector => !/(defs|stop|linearGradient)/i.test(selector))).toBe(true);
      expect(selectors).toContain('#background');
      expect(selectors).toContain('#subject');
    } finally {
      await sessionManager.close(svgSession.id).catch(() => {});
    }
  });

  it('多个 SVG 绘图组不应递归展开每个图元', async () => {
    const { sessionManager } = await import('../../src/session/session-manager.js');
    const svgSession = await sessionManager.create(true);

    try {
      await svgSession.page.setContent(`
        <main>
          <svg id="scene" viewBox="0 0 100 60">
            <g id="wheel-a">${'<circle cx="20" cy="20" r="8"/>'.repeat(24)}</g>
            <g id="wheel-b">${'<line x1="40" y1="20" x2="48" y2="28"/>'.repeat(24)}</g>
            <g id="frame">${'<path d="M0 0h20v20H0z"/>'.repeat(24)}</g>
            <g id="subject">${'<path d="M0 0h20v20H0z"/>'.repeat(24)}</g>
          </svg>
        </main>
      `);

      const config = await focusSet(svgSession.id, svgSession.page, [
        { mode: 'selector', selector: '#wheel-a' },
        { mode: 'selector', selector: '#wheel-b' },
        { mode: 'selector', selector: '#frame' },
        { mode: 'selector', selector: '#subject' },
      ]);
      const selectors = config.expandedNodes
        .map(node => node.resolvedSelector)
        .filter((selector): selector is string => !!selector);

      expect(selectors.length).toBeLessThanOrEqual(8);
      expect(selectors.every(selector => !/(circle|line|path):nth-of-type/i.test(selector))).toBe(true);
    } finally {
      await sessionManager.close(svgSession.id).catch(() => {});
    }
  });

  it('应清除聚焦', () => {
    const cleared = focusClear(sessionId);
    expect(cleared).toBe(true);
    expect(focusPreview(sessionId)).toBeNull();
  });

  it('应关闭会话', async () => {
    const { sessionManager } = await import('../../src/session/session-manager.js');
    await sessionManager.close(sessionId);
  });
});
