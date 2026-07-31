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
  mode: z.enum(['semantic', 'selector', 'text', 'relation']).describe('搜索模式。semantic 按 ARIA role；selector 按 CSS；text 按可见文本；relation 按 DOM 关系。relation 查询必须以 :parent、:children、:siblings 或 :overlay 结尾，避免 CSS 伪类歧义'),
  query: z.string().describe('查询格式：semantic 为 "button" 或 "button:提交"；selector 为 CSS 选择器；text 为可见文本；relation 为 "CSS选择器:children" 等关系后缀。返回的 selector 始终是可直接交给 page_action 的 CSS 选择器'),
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
]).array().describe('聚焦元素字段。不传则默认追踪 visibility/rect/style.opacity/style.transform。SVG 绘图组默认按组级节点采样，不会递归枚举所有 path/circle/line。layout_shift、longtask、console_error 属于全局诊断，会在时间窗中自动采集，无需放入此列表');

export const focusSetInputSchema = z.object({
  session_id: sessionIdSchema,
  targets: focusTargetSchema.array().min(1).describe('聚焦目标数组，至少 1 个。支持 4 种模式：selector（CSS 选择器）、semantic（ARIA role）、text（可见文本）、relation（DOM 关系）。SVG 绘图组默认按组级节点聚焦；单个 path/circle/line 请直接传其 selector 或显式使用 relation=children'),
  watch_fields: watchFieldsSchema.optional(),
});

export const focusAddInputSchema = z.object({
  session_id: sessionIdSchema,
  targets: focusTargetSchema.array().min(1).describe('要追加的聚焦目标数组，格式同 focus_set；SVG 绘图组默认按组级节点聚焦，不递归枚举内部图元'),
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
    fps: z.number().int().min(1).max(60).optional().describe('目标采样帧率（1-60）。60fps 使用 requestAnimationFrame 尽量逐帧采集；低于 60fps 使用定时采样。实际帧数受浏览器刷新率、页面负载和动画是否产生可观测变化影响。不传则使用低开销默认值'),
  }).optional().describe('采样率配置，不传则使用默认值'),
});

export const pageActionInputSchema = z.object({
  session_id: sessionIdSchema,
  action: z.enum(['click', 'hover', 'type', 'scroll', 'keydown']).describe('动作类型。click/hover/type 必须提供 selector；type 还必须提供 value（空字符串也有效）；scroll 使用 scrollX/scrollY；keydown 必须提供 key'),
  selector: z.string().optional().describe('目标元素的 CSS 选择器，只能使用 page_map 或 element_search 返回的 selector，或源码中的 data-testid/id/class 构造。click/hover/type 必须提供'),
  value: z.string().optional().describe('type 要填入的文本；允许空字符串，用于清空输入框'),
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
