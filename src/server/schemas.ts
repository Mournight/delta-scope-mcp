/**
 * 所有 MCP tool 的 Zod input/输出 schema 定义
 */
import * as z from 'zod/v4';

// ─── 通用 ───

export const sessionIdSchema = z.string().describe('会话 ID');

// ─── 阶段 1：骨架 tools ───

export const versionInputSchema = z.object({});

export const versionOutputSchema = z.object({
  ok: z.literal(true),
  data: z.object({
    name: z.string(),
    version: z.string(),
    protocolVersion: z.string(),
  }),
});

export const statusInputSchema = z.object({});

export const statusOutputSchema = z.object({
  ok: z.literal(true),
  data: z.object({
    status: z.enum(['running', 'shutting_down']),
    uptime: z.number(),
    activeSessions: z.number(),
    activeWindows: z.number(),
  }),
});

// ─── 阶段 2：会话 tools ───

export const sessionCreateInputSchema = z.object({
  headless: z.boolean().default(true).describe('是否无头模式启动 Chromium'),
});

export const sessionAttachInputSchema = z.object({
  endpointURL: z.string().describe('Chrome DevTools Protocol 端点 URL，如 http://localhost:9222。通过 --remote-debugging-port 启动的 Chrome 实例提供'),
});

export const sessionListInputSchema = z.object({});

export const sessionCloseInputSchema = z.object({
  session_id: sessionIdSchema,
});

export const pageOpenInputSchema = z.object({
  session_id: sessionIdSchema,
  url: z.string().describe('要打开的完整 URL，如 http://localhost:3000 或 https://example.com'),
});

export const pageReloadInputSchema = z.object({
  session_id: sessionIdSchema,
});

// ─── 阶段 3：建图 tools ───

export const pageMapInputSchema = z.object({
  session_id: sessionIdSchema,
});

export const elementSearchInputSchema = z.object({
  session_id: sessionIdSchema,
  mode: z.enum(['semantic', 'selector', 'text', 'relation']).describe('搜索模式。semantic: 按 ARIA role 搜索，query 格式 "role" 或 "role:name"；selector: 用 CSS 选择器搜索；text: 按可见文本搜索（不区分大小写）；relation: 按 DOM 关系搜索，query 格式 "css_selector:relation"，relation 为 parent/children/siblings/overlay'),
  query: z.string().describe('搜索查询，格式取决于 mode。semantic: "button" 或 "button:提交"；selector: "[data-testid=\\"btn\\"]"；text: "确定"；relation: "[data-testid=\\"form\\"]:children"'),
});

export const elementInspectInputSchema = z.object({
  session_id: sessionIdSchema,
  selector: z.string().describe('CSS 选择器。从 page_map 返回结果提取，或从目标项目源码中查找 data-testid/id/class 构造'),
});

// ─── 阶段 4：聚焦 tools ───

const focusTargetSchema = z.union([
  z.object({ mode: z.literal('semantic'), role: z.string().describe('ARIA role，如 button/input/link'), name: z.string().optional().describe('可选的 accessible name 过滤') }),
  z.object({ mode: z.literal('selector'), selector: z.string().describe('CSS 选择器，从 page_map 提取或从目标项目源码查找 data-testid/id 构造') }),
  z.object({ mode: z.literal('text'), pattern: z.string().describe('可见文本模式，不区分大小写') }),
  z.object({ mode: z.literal('relation'), anchor: z.string().describe('锚点元素的 CSS 选择器'), relation: z.enum(['parent', 'children', 'siblings', 'overlay']).describe('DOM 关系类型') }),
]);

const watchFieldsSchema = z.enum([
  'visibility', 'rect', 'style.display', 'style.visibility', 'style.opacity',
  'style.transform', 'style.zIndex', 'style.overflow', 'scroll', 'animation',
  'layout_shift', 'longtask', 'console_error',
]).array().describe('要追踪的字段列表。不传则默认追踪 visibility/rect/style.opacity/style.transform');

export const focusSetInputSchema = z.object({
  session_id: sessionIdSchema,
  targets: focusTargetSchema.array().min(1).describe('聚焦目标数组，至少 1 个。支持 4 种模式：selector（CSS 选择器）、semantic（ARIA role）、text（可见文本）、relation（DOM 关系）'),
  watch_fields: watchFieldsSchema.optional(),
});

export const focusAddInputSchema = z.object({
  session_id: sessionIdSchema,
  targets: focusTargetSchema.array().min(1).describe('要追加的聚焦目标数组，格式同 focus_set'),
});

export const focusClearInputSchema = z.object({
  session_id: sessionIdSchema,
});

export const focusPreviewInputSchema = z.object({
  session_id: sessionIdSchema,
});

// ─── 阶段 8：时间窗 tools ───

export const timelineStartInputSchema = z.object({
  session_id: sessionIdSchema,
  sampling: z.object({
    focus: z.number().int().min(16).max(5000).optional().describe('聚焦属性轮询间隔(ms)，默认 100'),
    animation: z.number().int().min(16).max(5000).optional().describe('动画采样间隔(ms)，默认 200'),
    scroll: z.number().int().min(16).max(5000).optional().describe('滚动节流间隔(ms)，默认 100'),
  }).optional().describe('采样率配置，不传则使用默认值'),
});

export const pageActionInputSchema = z.object({
  session_id: sessionIdSchema,
  action: z.enum(['click', 'hover', 'type', 'scroll', 'keydown']).describe('动作类型。click: 点击元素（需 selector）；hover: 悬停元素（需 selector）；type: 输入文本（需 selector + value）；scroll: 鼠标滚轮（需 scrollX/scrollY）；keydown: 按键（需 key）'),
  selector: z.string().optional().describe('目标元素的 CSS 选择器，从 page_map 提取或从目标项目源码查找 data-testid/id 构造。click/hover/type 动作需要此参数'),
  value: z.string().optional().describe('type 动作要输入的文本内容'),
  scrollX: z.number().optional().describe('scroll 动作的水平滚动像素值，正数向右'),
  scrollY: z.number().optional().describe('scroll 动作的垂直滚动像素值，正数向下'),
  key: z.string().optional().describe('keydown 动作的按键名，如 "Enter"、"Escape"、"Tab"、"ArrowDown"'),
});

export const timelineStopInputSchema = z.object({
  session_id: sessionIdSchema,
});

export const timelineSampleInputSchema = z.object({
  session_id: sessionIdSchema,
});

// ─── 阶段 9-10：查询 tools ───

export const timelineGetDeltaInputSchema = z.object({
  session_id: sessionIdSchema,
});

export const timelineGetAnomaliesInputSchema = z.object({
  session_id: sessionIdSchema,
});

export const timelineGetKeyframesInputSchema = z.object({
  session_id: sessionIdSchema,
});

export const timelineExportBundleInputSchema = z.object({
  session_id: sessionIdSchema,
});
