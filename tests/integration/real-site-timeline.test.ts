/**
 * 实站集成测试：对本地 127.0.0.1:5173 前端进行完整的动态时间窗采集验证
 * 覆盖：登录 → 聚焦 → 录制 → 交互 → 停止 → 编译 → 产物输出
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { resolve } from 'node:path';
import { sessionManager } from '../../src/session/session-manager.js';
import { timelineManager } from '../../src/timeline/manager.js';
import { focusSet, focusGet } from '../../src/map/focus-engine.js';
import type { SessionContext } from '../../src/session/context.js';

const SITE_URL = 'http://127.0.0.1:5173';
const LOGIN_USER = '111';
const LOGIN_PASS = '111111';

let session: SessionContext;

beforeAll(async () => {
  session = await sessionManager.create(true);
});

afterAll(async () => {
  timelineManager.clearSession(session.id);
  await sessionManager.close(session.id).catch(() => {});
});

describe('实站动态采集', () => {
  it('应完成登录→聚焦→录制→交互→编译全流程', async () => {
    // ── 1. 打开登录页 ──
    await session.page.goto(SITE_URL + '/#/login', {
      waitUntil: 'networkidle',
      timeout: 15_000,
    });

    // 等待 SPA 渲染登录表单
    await session.page.getByLabel('用户名').waitFor({ state: 'visible', timeout: 10_000 });

    // ── 2. 登录 ──
    await session.page.getByLabel('用户名').fill(LOGIN_USER);
    await session.page.getByLabel('密码').fill(LOGIN_PASS);
    await session.page.getByRole('button', { name: '进入工作台' }).click();
    await session.page.waitForURL(/#\/project/, { timeout: 10_000 }).catch(() => {});
    await session.page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
    await session.page.waitForTimeout(1500);

    const currentUrl = session.page.url();
    console.log('登录后 URL:', currentUrl);

    // ── 3. 设置聚焦目标（真实 UI 元素） ──
    const focusConfig = await focusSet(session.id, session.page, [
      { mode: 'selector', selector: 'button:has-text("保存")' },
      { mode: 'selector', selector: 'button:has-text("新建项目")' },
      { mode: 'selector', selector: 'textarea, input[placeholder*="消息"]' },
    ], ['visibility', 'rect', 'style.opacity', 'style.transform']);
    expect(focusConfig.targets.length).toBeGreaterThan(0);

    // ── 4. 启动时间窗录制 ──
    const window = await timelineManager.start(session);
    expect(window.status).toBe('recording');
    console.log('时间窗启动:', window.id);

    // 等待浏览器侧观察器跑起来
    await session.page.waitForTimeout(600);

    // ── 5. 执行真实交互 ──

    // 5a. 点击"新建项目"按钮
    const newProjectBtn = session.page.locator('button:has-text("新建项目")').first();
    if (await newProjectBtn.isVisible().catch(() => false)) {
      await newProjectBtn.click().catch(() => {});
      timelineManager.recordAction(session.id, 'click', { selector: 'button:has-text("新建项目")' });
      await session.page.waitForTimeout(800);
      await timelineManager.captureActionKeyframe(session, 'click-new-project');
    }

    // 5b. 在聊天输入框中输入文本
    const chatInput = session.page.locator('textarea, input[placeholder*="消息"]').first();
    if (await chatInput.isVisible().catch(() => false)) {
      await chatInput.fill('DeltaScope 动态采集测试消息');
      timelineManager.recordAction(session.id, 'type', { selector: 'textarea', value: 'DeltaScope 动态采集测试消息' });
      await session.page.waitForTimeout(500);
      await timelineManager.captureActionKeyframe(session, 'type-chat-input');
    }

    // 5c. 点击"保存"按钮
    const saveBtn = session.page.locator('button:has-text("保存")').first();
    if (await saveBtn.isVisible().catch(() => false)) {
      await saveBtn.click().catch(() => {});
      timelineManager.recordAction(session.id, 'click', { selector: 'button:has-text("保存")' });
      await session.page.waitForTimeout(500);
      await timelineManager.captureActionKeyframe(session, 'click-save');
    }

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
