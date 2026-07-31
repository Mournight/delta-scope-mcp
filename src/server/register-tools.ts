/**
 * 统一注册所有 MCP tools
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { LATEST_PROTOCOL_VERSION } from '@modelcontextprotocol/sdk/types.js';
import { createModuleLogger } from '../utils/logger.js';
import { sessionManager } from '../session/session-manager.js';
import { generatePageMap } from '../map/page-map.js';
import { searchElements } from '../map/selector-engine.js';
import { focusSet, focusAdd, focusClear, focusPreview } from '../map/focus-engine.js';
import { timelineManager } from '../timeline/manager.js';
import { VERSION, NAME } from './create-server.js';

const log = createModuleLogger('register-tools');
type Schemas = typeof import('./schemas.js');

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

export async function registerTools(server: McpServer): Promise<void> {
  // 使用查询参数隔离 ESM 缓存，使开发态 schema 修改能在同一进程生效。
  const s = await import(`./schemas.js?deltaScopeSchema=${Date.now()}`) as Schemas;
  // ─── 阶段 1：骨架 tools ───

  server.registerTool('version', {
    description: '返回 DeltaScope 的 name、package version 和 SDK 最新支持的 MCP 协议版本。无需 session；用于确认当前实际加载的服务版本。',
    inputSchema: s.versionInputSchema,
  }, async () => {
    return ok({
      name: NAME,
      version: VERSION,
      protocolVersion: LATEST_PROTOCOL_VERSION,
    }, '调用 status 查看服务状态');
  });

  server.registerTool('status', {
    description: '返回服务是否运行、进程 uptime、活跃浏览器会话数和录制中的时间窗数。无需 session；不能替代 session_list 的详细列表。',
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
    description: '启动一个与用户浏览器隔离的 Chromium 会话并返回 session_id。默认无头；必须先调用 page_open 才能访问页面，结束后调用 session_close 释放资源。',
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
    description: '通过 Chrome DevTools Protocol endpointURL 附着已有 Chromium，返回 session_id。endpointURL 必须是已启用远程调试的实例地址；成功后用 page_map/page_open 继续。',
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
    description: '列出当前 MCP 进程管理的所有浏览器会话及其 mode/status/createdAt。用于找回已有 session_id；对已关闭或其他 MCP 进程的会话不可见。',
    inputSchema: s.sessionListInputSchema,
  }, async () => {
    const sessions = sessionManager.list();
    return ok({ sessions }, sessions.length > 0 ? '调用 page_map 获取页面结构' : undefined);
  });

  server.registerTool('session_close', {
    description: '关闭指定 session_id 的浏览器并释放其录制、聚焦和文件资源。会话不存在时返回 SESSION_NOT_FOUND；不要在仍需查询时间线时调用。',
    inputSchema: s.sessionCloseInputSchema,
  }, async ({ session_id }) => {
    const result = await sessionManager.close(session_id);
    if (!result) {
      return err('SESSION_NOT_FOUND', `会话 ${session_id} 不存在`);
    }
    timelineManager.clearSession(session_id);
    focusClear(session_id);
    return ok({ closed: session_id });
  });

  server.registerTool('page_open', {
    description: '在已有 session_id 中打开完整 URL，并返回标题和 viewport。打开后用 page_map 获取 CSS selector；录制进行中打开新页面会重新挂载采集器。',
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
    description: '重载当前页面并等待 DOMContentLoaded。录制期间会重新挂载页面采集器；重载不会改变 session_id。',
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
    description: '输出页面标题、viewport、landmarks、interactives、panels、scrollContainers 和 overlays。所有返回的 selector 都是可直接交给 page_action/element_inspect/focus_set 的 CSS 选择器；优先复用 data-testid 或 id。',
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
    description: '按 semantic/selector/text/relation 搜索页面元素。返回结果中的 selector 始终是 CSS 选择器，可直接传给 page_action、element_inspect 或 focus_set；relation 查询用 CSS 选择器加末尾关系后缀 :parent/:children/:siblings/:overlay。',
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
    description: '检查一个 CSS selector 命中的第一个元素，返回 rect/visible/styles/role/name/children/animations。找不到元素时返回 found=false；selector 应来自 page_map/element_search 或源码中的稳定 CSS 选择器。',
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
    description: '覆盖当前聚焦配置，只追踪目标及其关联节点以控制上下文体积。selector 必须是有效且当前存在的 CSS 选择器；semantic 使用 ARIA role/name，text 使用可见文本，relation 使用 anchor 加 parent/children/siblings/overlay。默认聚焦 SVG 根节点只展开第一层可见图层，聚焦 SVG 绘图组只观察组级变换及父/同级关联，不递归枚举 path/circle/line；要看单个图元请直接把它作为 selector，或显式使用 relation=children。动画观察仍会通过目标包含关系覆盖聚焦目标的后代动画。可选 watch_fields 仅填写元素字段；长任务、CLS、控制台错误会全局自动采集。',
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
    description: '向已有聚焦配置追加目标，并同步加入这些目标的关联节点。必须先调用 focus_set；selector/semantic/text/relation 规则与 focus_set 相同。SVG 绘图组默认只加入组级观察范围，不递归枚举内部 path/circle/line；需要单个图元时请直接追加其 selector 或显式使用 relation=children。',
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
    description: '清除当前 session 的所有聚焦目标。之后时间窗仍可录制全局 rrweb、动画和性能事件，但不再采集已清除元素的焦点字段。',
    inputSchema: s.focusClearInputSchema,
  }, async ({ session_id }) => {
    const session = sessionManager.get(session_id);
    if (!session) return err('SESSION_NOT_FOUND', `会话 ${session_id} 不存在`);
    const cleared = focusClear(session_id);
    await timelineManager.refreshRecording(session);
    return ok({ cleared });
  });

  server.registerTool('focus_preview', {
    description: '返回当前聚焦 targets、expandedNodes 和 watch_fields，不启动或停止录制。没有配置时返回空数组。',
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
    description: '开启一个新的动态时间窗。必须先有有效 session_id；同一 session 不能同时录制两个窗口。建议先用 focus_set 选择具体目标以控制原始数据量。sampling.fps 为 1-60 的目标值，60 使用 requestAnimationFrame 尽量逐帧采集，且只记录有可观测变化的样本；实际帧数受刷新率、页面可见性、页面负载和动画类型影响。不传则使用低开销默认值（动画约 5fps）。',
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
    description: '在录制窗口内执行一个动作并记录 action/keyframe。click/hover/type 必须有 CSS selector；type 必须有 value（空字符串有效）；scroll 至少提供 scrollX 或 scrollY；keydown 必须有 key。成功返回后调用 timeline_stop。',
    inputSchema: s.pageActionInputSchema,
  }, async ({ session_id, action, selector, value, scrollX, scrollY, key }) => {
    const session = sessionManager.get(session_id);
    if (!session) return err('SESSION_NOT_FOUND', `会话 ${session_id} 不存在`);

    if ((action === 'click' || action === 'hover') && !selector) {
      return err('ACTION_ARGUMENT_INVALID', `${action} 动作必须提供 CSS selector`);
    }
    if (action === 'type' && (!selector || value === undefined)) {
      return err('ACTION_ARGUMENT_INVALID', 'type 动作必须同时提供 CSS selector 和 value（允许空字符串）');
    }
    if (action === 'scroll' && scrollX === undefined && scrollY === undefined) {
      return err('ACTION_ARGUMENT_INVALID', 'scroll 动作至少需要提供 scrollX 或 scrollY');
    }
    if (action === 'keydown' && !key) {
      return err('ACTION_ARGUMENT_INVALID', 'keydown 动作必须提供 key');
    }
    if (timelineManager.sample(session_id)?.status !== 'recording') {
      return err('ACTION_NOT_RECORDING', '当前没有录制中的时间窗，请先调用 timeline_start');
    }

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
          if (selector && value !== undefined) {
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
    description: '停止当前录制并编译原始事件为语义 delta、异常和关键帧索引。成功后调用 timeline_get_delta、timeline_get_anomalies、timeline_get_keyframes 或 timeline_export_bundle。',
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
    description: '不停止录制，返回当前时间窗最近的原始事件（最多 50 条）和 recording/compiling/done 状态。用于确认采集是否有数据；完整语义结果须先 timeline_stop。',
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
    description: '读取最近一次已完成时间窗的语义事件时间线和 compactSummary。必须先成功调用 timeline_stop。浏览器可识别的 CSS transition、CSS @keyframes 和 WAAPI 通常生成 animation_started/animation_progressed/animation_finished；无限循环动画的 animation_progressed 会提供当前迭代内 progress 和 currentIteration。JS requestAnimationFrame/setInterval 或未被 document.getAnimations 暴露的绘制通常表现为 style_changed/rect_changed，具体取决于聚焦字段。结果会合并重复变化，只保留动画关键点和异常间隔；完整原始样本请调用 timeline_export_bundle。',
    inputSchema: s.timelineGetDeltaInputSchema,
  }, async ({ session_id }) => {
    const session = sessionManager.get(session_id);
    if (!session) return err('SESSION_NOT_FOUND', `会话 ${session_id} 不存在`);
    const delta = timelineManager.getDelta(session_id);
    if (!delta) return err('TIMELINE_NOT_READY', `会话 ${session_id} 当前无已完成时间窗`);
    return ok(delta, '调用 timeline_get_anomalies 获取异常列表');
  });

  server.registerTool('timeline_get_anomalies', {
    description: '读取最近一次已完成时间窗的 8 类异常分析结果及证据事件 ID。必须先成功调用 timeline_stop；空数组表示本窗口未检测到异常，不代表未采集。',
    inputSchema: s.timelineGetAnomaliesInputSchema,
  }, async ({ session_id }) => {
    const session = sessionManager.get(session_id);
    if (!session) return err('SESSION_NOT_FOUND', `会话 ${session_id} 不存在`);
    const anomalies = timelineManager.getAnomalies(session_id);
    if (!anomalies) return err('TIMELINE_NOT_READY', `会话 ${session_id} 当前无已完成时间窗`);
    return ok({ anomalies });
  });

  server.registerTool('timeline_get_keyframes', {
    description: '返回时间窗 start/动作/stop 等关键帧的文件索引。它不是每个采样帧的截图；压缩后的动画关键点在 timeline_get_delta，完整原始动画样本在 timeline_export_bundle 导出的 timeline.rawEvents。',
    inputSchema: s.timelineGetKeyframesInputSchema,
  }, async ({ session_id }) => {
    const session = sessionManager.get(session_id);
    if (!session) return err('SESSION_NOT_FOUND', `会话 ${session_id} 不存在`);
    return ok({ keyframes: timelineManager.getKeyframes(session_id) });
  });

  server.registerTool('timeline_export_bundle', {
    description: '将已完成时间窗的 timeline、anomalies、keyframes 导出为一个 JSON bundle 文件并返回绝对路径。必须先成功调用 timeline_stop。',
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
