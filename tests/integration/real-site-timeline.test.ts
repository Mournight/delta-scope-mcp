/**
 * 复杂页面集成测试：对仓库内的 agent-platform fixture 进行完整动态时间窗采集验证。
 * 覆盖：建图 → 聚焦 → 录制 → 多次交互 → 停止 → 编译 → 产物输出。
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { sessionManager } from '../../src/session/session-manager.js';
import { timelineManager } from '../../src/timeline/manager.js';
import { focusSet, focusGet } from '../../src/map/focus-engine.js';
import type { SessionContext } from '../../src/session/context.js';

const FIXTURE_URL = pathToFileURL(resolve(process.cwd(), 'tests', 'fixtures', 'agent-platform', 'index.html')).href;

let session: SessionContext;

beforeAll(async () => {
  session = await sessionManager.create(true);
});

afterAll(async () => {
  timelineManager.clearSession(session.id);
  await sessionManager.close(session.id).catch(() => {});
});

describe('复杂页面动态采集', () => {
  it('应完成建图→聚焦→录制→交互→编译全流程', async () => {
    // ── 1. 打开本地复杂 fixture ──
    await session.page.goto(FIXTURE_URL, { waitUntil: 'domcontentloaded' });

    // ── 2. 设置聚焦目标（覆盖按钮、弹层、动态面板和动画区域） ──
    const focusConfig = await focusSet(session.id, session.page, [
      { mode: 'selector', selector: '[data-testid="open-modal-btn"]' },
      { mode: 'selector', selector: '[data-testid="modal-backdrop"]' },
      { mode: 'selector', selector: '[data-testid="modal"]' },
      { mode: 'selector', selector: '[data-testid="dynamic-panel-content"]' },
      { mode: 'selector', selector: '[data-testid="stream-progress"]' },
    ], ['visibility', 'rect', 'style.opacity', 'style.transform']);
    expect(focusConfig.targets.length).toBeGreaterThan(0);

    // ── 3. 启动时间窗录制 ──
    const window = await timelineManager.start(session);
    expect(window.status).toBe('recording');
    console.log('时间窗启动:', window.id);

    // 等待浏览器侧观察器跑起来
    await session.page.waitForTimeout(600);

    // ── 4. 执行真实交互 ──
    await session.page.locator('[data-testid="open-modal-btn"]').click();
    timelineManager.recordAction(session.id, 'click', { selector: '[data-testid="open-modal-btn"]' });
    await session.page.waitForTimeout(350);
    await session.page.locator('[data-testid="modal-confirm"]').click();
    timelineManager.recordAction(session.id, 'click', { selector: '[data-testid="modal-confirm"]' });
    await session.page.waitForTimeout(350);

    await session.page.locator('[data-testid="tab-dynamic"]').click();
    timelineManager.recordAction(session.id, 'click', { selector: '[data-testid="tab-dynamic"]' });
    await session.page.locator('[data-testid="inject-panel-btn"]').click();
    timelineManager.recordAction(session.id, 'click', { selector: '[data-testid="inject-panel-btn"]' });
    await session.page.waitForTimeout(500);
    await timelineManager.captureActionKeyframe(session, 'inject-dynamic-panel');

    await session.page.locator('[data-testid="input-name"]').fill('DeltaScope 动态采集测试');
    timelineManager.recordAction(session.id, 'type', { selector: '[data-testid="input-name"]', value: 'DeltaScope 动态采集测试' });
    await session.page.locator('[data-testid="form-submit"]').click();
    timelineManager.recordAction(session.id, 'click', { selector: '[data-testid="form-submit"]' });
    await session.page.waitForTimeout(500);
    await timelineManager.captureActionKeyframe(session, 'submit-form');

    await session.page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    timelineManager.recordAction(session.id, 'scroll', { scrollY: 9999 });

    // 等待观察器采集更多事件
    await session.page.waitForTimeout(1000);

    // ── 6. 采样检查 ──
    const sample = timelineManager.sample(session.id);
    expect(sample).not.toBeNull();
    console.log(
      '采样事件数:', sample!.events.length,
      '来源分布:', [...new Set(sample!.events.map(e => e.source))],
    );
    expect(sample!.events.length).toBeGreaterThan(0);

    // 至少要有浏览器侧事件（rrweb / focus-observer / animation 之一）
    const browserEvents = sample!.events.filter(
      e => e.source === 'rrweb' || e.source === 'focus-observer' || e.source === 'animation',
    );
    console.log('浏览器侧事件数:', browserEvents.length);
    expect(browserEvents.length).toBeGreaterThan(0);

    // ── 7. 停止录制并编译 ──
    const completedWindow = await timelineManager.stop(session);
    expect(completedWindow.status).toBe('done');
    console.log(
      '编译完成:', completedWindow.id,
      '原始事件:', completedWindow.rawEvents.length,
      '语义事件:', completedWindow.semanticEvents.length,
    );
    expect(completedWindow.rawEvents.length).toBeGreaterThan(0);
    expect(completedWindow.semanticEvents.length).toBeGreaterThan(0);

    // ── 8. 获取 delta ──
    const delta = timelineManager.getDelta(session.id);
    expect(delta).not.toBeNull();
    expect(delta!.semanticEvents.length).toBeGreaterThan(0);
    console.log('Delta 语义事件数:', delta!.semanticEvents.length, '摘要:', delta!.compactSummary.slice(0, 80));

    // ── 9. 获取异常 ──
    const anomalies = timelineManager.getAnomalies(session.id);
    expect(anomalies).not.toBeNull();
    console.log('异常数:', anomalies!.length);

    // ── 10. 获取关键帧 ──
    const keyframes = timelineManager.getKeyframes(session.id);
    expect(keyframes.length).toBeGreaterThan(0);
    console.log('关键帧数:', keyframes.length);

    // ── 11. 导出 bundle ──
    const exportPath = timelineManager.exportBundle(session);
    expect(exportPath).not.toBeNull();
    console.log('Bundle 导出路径:', exportPath);
  }, 60_000);
});
