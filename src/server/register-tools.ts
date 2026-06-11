/**
 * 统一注册所有 MCP tools
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { createModuleLogger } from '../utils/logger.js';
import { sessionManager } from '../session/session-manager.js';
import { generatePageMap } from '../map/page-map.js';
import { searchElements } from '../map/selector-engine.js';
import { focusSet, focusAdd, focusClear, focusPreview } from '../map/focus-engine.js';
import { timelineManager } from '../timeline/manager.js';
import { VERSION, NAME } from './create-server.js';
import * as s from './schemas.js';

const log = createModuleLogger('register-tools');

/** 构建成功返回 */
function ok(data: unknown, nextHint?: string): CallToolResult {
  return {
    content: [{ type: 'text', text: typeof data === 'string' ? data : JSON.stringify(data, null, 2) }],
    structuredContent: { ok: true, data, nextHint },
  };
}

/** 构建错误返回 */
function err(code: string, message: string, retryable: boolean = false): CallToolResult {
  return {
    content: [{ type: 'text', text: `错误: ${message}` }],
    structuredContent: { ok: false, error: { code, message, retryable } },
    isError: true,
  };
}

function implicitRole(tagName: string): string {
  const map: Record<string, string> = {
    a: 'link', button: 'button', input: 'textbox', select: 'combobox',
    textarea: 'textbox', img: 'img', nav: 'navigation', main: 'main',
    header: 'banner', footer: 'contentinfo', aside: 'complementary',
    form: 'form', table: 'table', ul: 'list', ol: 'list', li: 'listitem',
    h1: 'heading', h2: 'heading', h3: 'heading', h4: 'heading', h5: 'heading', h6: 'heading',
    section: 'region', article: 'article', dialog: 'dialog', details: 'group',
    summary: 'button', fieldset: 'group', progress: 'progressbar',
    meter: 'meter', output: 'status', canvas: 'img',
  };
  return map[tagName] ?? tagName;
}

export function registerTools(server: McpServer): void {
  // ─── 阶段 1：骨架 tools ───

  server.registerTool('version', {
    description: '返回 DeltaScope 版本信息',
    inputSchema: s.versionInputSchema,
  }, async () => {
    return ok({
      name: NAME,
      version: VERSION,
      protocolVersion: '2025-03-26',
    }, '调用 status 查看服务状态');
  });

  server.registerTool('status', {
    description: '返回 DeltaScope 服务状态',
    inputSchema: s.statusInputSchema,
  }, async () => {
    return ok({
      status: 'running',
      uptime: Math.round(process.uptime()),
      activeSessions: sessionManager.activeCount,
      activeWindows: timelineManager.activeCount,
    });
  });

  // ─── 阶段 2：会话 tools ───

  server.registerTool('session_create', {
    description: '启动 isolated 模式 Chromium 浏览器会话',
    inputSchema: s.sessionCreateInputSchema,
  }, async ({ headless }) => {
    try {
      const session = await sessionManager.create(headless);
      return ok(
        { session_id: session.id, mode: session.mode },
        '调用 page_open 打开目标页面',
      );
    } catch (error) {
      return err('SESSION_CREATE_FAILED', error instanceof Error ? error.message : String(error));
    }
  });

  server.registerTool('session_attach', {
    description: '附着到已有 Chromium 实例（通过 CDP 端点）',
    inputSchema: s.sessionAttachInputSchema,
  }, async ({ endpointURL }) => {
    try {
      const session = await sessionManager.attach(endpointURL);
      return ok(
        { session_id: session.id, mode: session.mode },
        '调用 page_map 获取页面结构',
      );
    } catch (error) {
      return err('SESSION_ATTACH_FAILED', error instanceof Error ? error.message : String(error), true);
    }
  });

  server.registerTool('session_list', {
    description: '列出所有活跃会话',
    inputSchema: s.sessionListInputSchema,
  }, async () => {
    const sessions = sessionManager.list();
    return ok({ sessions }, sessions.length > 0 ? '调用 page_map 获取页面结构' : undefined);
  });

  server.registerTool('session_close', {
    description: '关闭会话并释放浏览器资源',
    inputSchema: s.sessionCloseInputSchema,
  }, async ({ session_id }) => {
    const result = await sessionManager.close(session_id);
    if (!result) {
      return err('SESSION_NOT_FOUND', `会话 ${session_id} 不存在`);
    }
    timelineManager.clearSession(session_id);
    return ok({ closed: session_id });
  });

  server.registerTool('page_open', {
    description: '在指定会话中打开 URL',
    inputSchema: s.pageOpenInputSchema,
  }, async ({ session_id, url }) => {
    const session = sessionManager.get(session_id);
    if (!session) return err('SESSION_NOT_FOUND', `会话 ${session_id} 不存在`);
    try {
      await session.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await timelineManager.refreshRecording(session);
      const title = await session.page.title();
      return ok(
        { url, title, viewport: session.page.viewportSize() },
        '调用 page_map 获取页面结构图谱',
      );
    } catch (error) {
      return err('PAGE_OPEN_FAILED', error instanceof Error ? error.message : String(error));
    }
  });

  server.registerTool('page_reload', {
    description: '重载当前页面',
    inputSchema: s.pageReloadInputSchema,
  }, async ({ session_id }) => {
    const session = sessionManager.get(session_id);
    if (!session) return err('SESSION_NOT_FOUND', `会话 ${session_id} 不存在`);
    try {
      await session.page.reload({ waitUntil: 'domcontentloaded' });
      await timelineManager.refreshRecording(session);
      return ok({ reloaded: true });
    } catch (error) {
      return err('PAGE_RELOAD_FAILED', error instanceof Error ? error.message : String(error));
    }
  });

  // ─── 阶段 3：建图 tools（骨架，后续阶段填充实现） ───

  server.registerTool('page_map', {
    description: '输出页面结构图谱：区域、交互元素、面板、覆盖层等。返回结果中每个元素都包含 selector 字段（CSS 选择器），可直接传给 page_action/element_inspect/focus_set。如果返回的 selector 不够精确，应读取目标项目源码查找准确的 data-testid 或 id。',
    inputSchema: s.pageMapInputSchema,
  }, async ({ session_id }) => {
    const session = sessionManager.get(session_id);
    if (!session) return err('SESSION_NOT_FOUND', `会话 ${session_id} 不存在`);
    try {
      const pageMap = await generatePageMap(session.page);
      return ok(pageMap, '调用 element_search 搜索特定元素');
    } catch (error) {
      return err('PAGE_MAP_FAILED', error instanceof Error ? error.message : String(error));
    }
  });

  server.registerTool('element_search', {
    description: '多模式元素搜索。返回结果中的 selector 字段是 CSS 选择器，可直接传给 page_action/element_inspect/focus_set 使用。mode=semantic 按 ARIA role 搜索（query 格式: "role" 或 "role:name"）；mode=selector 用 CSS 选择器搜索；mode=text 按可见文本搜索；mode=relation 按 DOM 关系搜索（query 格式: "selector:relation"，relation=parent/children/siblings/overlay）。',
    inputSchema: s.elementSearchInputSchema,
  }, async ({ session_id, mode, query }) => {
    const session = sessionManager.get(session_id);
    if (!session) return err('SESSION_NOT_FOUND', `会话 ${session_id} 不存在`);
    try {
      const results = await searchElements(session.page, mode, query);
      return ok({ mode, query, results }, '调用 element_inspect 检查元素详情');
    } catch (error) {
      return err('ELEMENT_SEARCH_FAILED', error instanceof Error ? error.message : String(error));
    }
  });

  server.registerTool('element_inspect', {
    description: '获取元素详细状态：rect/visible/styles/role/name/children/animations。selector 是 CSS 选择器，从 page_map 返回结果提取，或从目标项目源码中查找 data-testid/id/class 构造。',
    inputSchema: s.elementInspectInputSchema,
  }, async ({ session_id, selector }) => {
    const session = sessionManager.get(session_id);
    if (!session) return err('SESSION_NOT_FOUND', `会话 ${session_id} 不存在`);
    try {
      const el = session.page.locator(selector).first();
      const count = await session.page.locator(selector).count();
      if (count === 0) return ok({ selector, found: false });

      const [visible, box, role, name, tagName, innerText, styles, animations] = await Promise.all([
        el.isVisible().catch(() => false),
        el.boundingBox().catch(() => null),
        el.getAttribute('role').catch(() => null),
        el.getAttribute('aria-label').catch(() => null),
        el.evaluate(e => e.tagName.toLowerCase()).catch(() => ''),
        el.innerText().catch(() => ''),
        el.evaluate(e => {
          const cs = getComputedStyle(e);
          return {
            display: cs.display, visibility: cs.visibility, opacity: cs.opacity,
            position: cs.position, zIndex: cs.zIndex, overflow: cs.overflow,
            transform: cs.transform, pointerEvents: cs.pointerEvents,
          };
        }).catch(() => ({})),
        el.evaluate(e => {
          const anims = document.getAnimations ? document.getAnimations().filter(a => {
            try { return (a.effect as any)?.target === e; } catch { return false; }
          }) : [];
          return anims.map(a => ({ name: (a as any).animationName ?? 'unknown', state: a.playState, duration: (a.effect?.getTiming?.().duration ?? 0) as number }));
        }).catch(() => []),
      ]);

      const children = await el.evaluate(e =>
        Array.from(e.children).slice(0, 20).map(c => ({
          tag: c.tagName.toLowerCase(),
          role: c.getAttribute('role'),
          name: c.getAttribute('aria-label'),
          testId: c.getAttribute('data-testid'),
        }))
      ).catch(() => []);

      return ok({
        selector, found: true, tag: tagName,
        rect: box ? { x: box.x, y: box.y, width: box.width, height: box.height } : null,
        visible, role: role ?? implicitRole(tagName), name: name ?? (innerText.slice(0, 100) || null),
        styles, animations, children,
      });
    } catch (error) {
      return err('ELEMENT_INSPECT_FAILED', error instanceof Error ? error.message : String(error));
    }
  });

  // ─── 阶段 4：聚焦 tools（骨架） ───

  server.registerTool('focus_set', {
    description: '设置聚焦目标（覆盖已有），只追踪焦点元素及关联区域。targets 中 mode=selector 时，selector 从 page_map 提取或从目标项目源码查找 data-testid/id 构造。mode=semantic 通过 ARIA role+name 查找。mode=text 通过可见文本查找。mode=relation 通过父子/sibling 关系查找。',
    inputSchema: s.focusSetInputSchema,
  }, async ({ session_id, targets, watch_fields }) => {
    const session = sessionManager.get(session_id);
    if (!session) return err('SESSION_NOT_FOUND', `会话 ${session_id} 不存在`);
    try {
      const config = await focusSet(session_id, session.page, targets, watch_fields as any);
      await timelineManager.refreshRecording(session);
      return ok({
        targets: config.targets.map(t => ({ id: t.id, target: t.target, selector: t.resolvedSelector })),
        watch_fields: config.watchFields,
        expandedNodes: config.expandedNodes.map(n => ({ selector: n.resolvedSelector })),
      }, '调用 timeline_start 开始录制');
    } catch (error) {
      return err('FOCUS_SET_FAILED', error instanceof Error ? error.message : String(error));
    }
  });

  server.registerTool('focus_add', {
    description: '追加聚焦目标。selector 格式同 focus_set，从 page_map 或 element_search 获取。',
    inputSchema: s.focusAddInputSchema,
  }, async ({ session_id, targets }) => {
    const session = sessionManager.get(session_id);
    if (!session) return err('SESSION_NOT_FOUND', `会话 ${session_id} 不存在`);
    try {
      const config = await focusAdd(session_id, session.page, targets as any);
      if (!config) return err('FOCUS_NOT_SET', '当前无聚焦配置，请先调用 focus_set');
      await timelineManager.refreshRecording(session);
      return ok({ added: targets.length, totalTargets: config.targets.length });
    } catch (error) {
      return err('FOCUS_ADD_FAILED', error instanceof Error ? error.message : String(error));
    }
  });

  server.registerTool('focus_clear', {
    description: '清除所有聚焦目标',
    inputSchema: s.focusClearInputSchema,
  }, async ({ session_id }) => {
    const session = sessionManager.get(session_id);
    if (!session) return err('SESSION_NOT_FOUND', `会话 ${session_id} 不存在`);
    const cleared = focusClear(session_id);
    await timelineManager.refreshRecording(session);
    return ok({ cleared });
  });

  server.registerTool('focus_preview', {
    description: '预览当前聚焦范围及其关联节点',
    inputSchema: s.focusPreviewInputSchema,
  }, async ({ session_id }) => {
    const session = sessionManager.get(session_id);
    if (!session) return err('SESSION_NOT_FOUND', `会话 ${session_id} 不存在`);
    const config = focusPreview(session_id);
    if (!config) return ok({ targets: [], expandedNodes: [], watch_fields: [] });
    return ok({
      targets: config.targets.map(t => ({ id: t.id, target: t.target, selector: t.resolvedSelector })),
      expandedNodes: config.expandedNodes.map(n => ({ selector: n.resolvedSelector })),
      watch_fields: config.watchFields,
    });
  });

  // ─── 阶段 8：时间窗 tools（骨架） ───

  server.registerTool('timeline_start', {
    description: '开启新时间窗，开始采集动态数据。sampling.fps 设置采样帧率（1-60）。不传则默认约 5fps。动画追踪有两种机制：动画观察器（animation_progressed，适合 CSS transition）和焦点观察器（rect_changed/style_changed，适合 CSS animation）。',
    inputSchema: s.timelineStartInputSchema,
  }, async ({ session_id, sampling }) => {
    const session = sessionManager.get(session_id);
    if (!session) return err('SESSION_NOT_FOUND', `会话 ${session_id} 不存在`);
    try {
      const window = await timelineManager.start(session, sampling);
      return ok({ window_id: window.id, status: window.status }, '调用 page_action 执行动作');
    } catch (error) {
      return err('TIMELINE_START_FAILED', error instanceof Error ? error.message : String(error));
    }
  });

  server.registerTool('page_action', {
    description: '在时间窗内执行用户动作。click/hover/type 需要 selector（CSS 选择器，从 page_map 提取或从目标项目源码查找 data-testid/id）；scroll 需要 scrollX/scrollY；keydown 需要 key。',
    inputSchema: s.pageActionInputSchema,
  }, async ({ session_id, action, selector, value, scrollX, scrollY, key }) => {
    const session = sessionManager.get(session_id);
    if (!session) return err('SESSION_NOT_FOUND', `会话 ${session_id} 不存在`);
    try {
      switch (action) {
        case 'click':
          if (selector) {
            await session.page.click(selector, { timeout: 5000 });
          }
          break;
        case 'hover':
          if (selector) {
            await session.page.hover(selector, { timeout: 5000 });
          }
          break;
        case 'type':
          if (selector && value) {
            await session.page.fill(selector, value, { timeout: 5000 });
          }
          break;
        case 'scroll':
          await session.page.mouse.wheel(scrollX ?? 0, scrollY ?? 0);
          break;
        case 'keydown':
          if (key) {
            await session.page.keyboard.press(key);
          }
          break;
      }
      timelineManager.recordAction(session_id, action, {
        selector: selector ?? null,
        value: value ?? null,
        scrollX: scrollX ?? null,
        scrollY: scrollY ?? null,
        key: key ?? null,
      });
      await session.page.waitForLoadState('domcontentloaded', { timeout: 1000 }).catch(() => {});
      await session.page.waitForTimeout(300).catch(() => {});
      await timelineManager.refreshRecording(session);
      await timelineManager.captureActionKeyframe(session, action);
      return ok({ action, selector: selector ?? null, executed: true }, '调用 timeline_stop 停止录制');
    } catch (error) {
      return err('ACTION_FAILED', error instanceof Error ? error.message : String(error));
    }
  });

  server.registerTool('timeline_stop', {
    description: '停止采集并触发编译',
    inputSchema: s.timelineStopInputSchema,
  }, async ({ session_id }) => {
    const session = sessionManager.get(session_id);
    if (!session) return err('SESSION_NOT_FOUND', `会话 ${session_id} 不存在`);
    try {
      const window = await timelineManager.stop(session);
      return ok({ status: window.status, window_id: window.id }, '调用 timeline_get_delta 获取语义增量');
    } catch (error) {
      return err('TIMELINE_STOP_FAILED', error instanceof Error ? error.message : String(error));
    }
  });

  server.registerTool('timeline_sample', {
    description: '不停止录制，获取当前中间状态',
    inputSchema: s.timelineSampleInputSchema,
  }, async ({ session_id }) => {
    const session = sessionManager.get(session_id);
    if (!session) return err('SESSION_NOT_FOUND', `会话 ${session_id} 不存在`);
    const sample = timelineManager.sample(session_id);
    if (!sample) return err('TIMELINE_NOT_FOUND', `会话 ${session_id} 当前无活跃时间窗`);
    return ok(sample);
  });

  // ─── 阶段 9-10：查询 tools（骨架） ───

  server.registerTool('timeline_get_delta', {
    description: '获取编译后的语义增量时间线',
    inputSchema: s.timelineGetDeltaInputSchema,
  }, async ({ session_id }) => {
    const session = sessionManager.get(session_id);
    if (!session) return err('SESSION_NOT_FOUND', `会话 ${session_id} 不存在`);
    const delta = timelineManager.getDelta(session_id);
    if (!delta) return err('TIMELINE_NOT_READY', `会话 ${session_id} 当前无已完成时间窗`);
    return ok(delta, '调用 timeline_get_anomalies 获取异常列表');
  });

  server.registerTool('timeline_get_anomalies', {
    description: '获取异常分析结果',
    inputSchema: s.timelineGetAnomaliesInputSchema,
  }, async ({ session_id }) => {
    const session = sessionManager.get(session_id);
    if (!session) return err('SESSION_NOT_FOUND', `会话 ${session_id} 不存在`);
    const anomalies = timelineManager.getAnomalies(session_id);
    if (!anomalies) return err('TIMELINE_NOT_READY', `会话 ${session_id} 当前无已完成时间窗`);
    return ok({ anomalies });
  });

  server.registerTool('timeline_get_keyframes', {
    description: '获取关键帧截图索引',
    inputSchema: s.timelineGetKeyframesInputSchema,
  }, async ({ session_id }) => {
    const session = sessionManager.get(session_id);
    if (!session) return err('SESSION_NOT_FOUND', `会话 ${session_id} 不存在`);
    return ok({ keyframes: timelineManager.getKeyframes(session_id) });
  });

  server.registerTool('timeline_export_bundle', {
    description: '导出完整 bundle（timeline+anomalies+keyframes）',
    inputSchema: s.timelineExportBundleInputSchema,
  }, async ({ session_id }) => {
    const session = sessionManager.get(session_id);
    if (!session) return err('SESSION_NOT_FOUND', `会话 ${session_id} 不存在`);
    const exportPath = timelineManager.exportBundle(session);
    if (!exportPath) return err('TIMELINE_NOT_READY', `会话 ${session_id} 当前无可导出的已完成时间窗`);
    return ok({ exportPath });
  });

  log.info('所有 tools 注册完成，共 23 个');
}
