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
