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
  endpointURL: z.string().describe('CDP 端点 URL，如 http://localhost:9222'),
});

export const sessionListInputSchema = z.object({});

export const sessionCloseInputSchema = z.object({
  session_id: sessionIdSchema,
});

export const pageOpenInputSchema = z.object({
  session_id: sessionIdSchema,
  url: z.string().describe('要打开的 URL'),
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
  mode: z.enum(['semantic', 'selector', 'text', 'relation']).describe('搜索模式'),
  query: z.string().describe('搜索查询'),
});

export const elementInspectInputSchema = z.object({
  session_id: sessionIdSchema,
  selector: z.string().describe('CSS 选择器或 data-testid'),
});

// ─── 阶段 4：聚焦 tools ───

const focusTargetSchema = z.union([
  z.object({ mode: z.literal('semantic'), role: z.string(), name: z.string().optional() }),
  z.object({ mode: z.literal('selector'), selector: z.string() }),
  z.object({ mode: z.literal('text'), pattern: z.string() }),
  z.object({ mode: z.literal('relation'), anchor: z.string(), relation: z.enum(['parent', 'children', 'siblings', 'overlay']) }),
]);

const watchFieldsSchema = z.enum([
  'visibility', 'rect', 'style.display', 'style.visibility', 'style.opacity',
  'style.transform', 'style.zIndex', 'style.overflow', 'scroll', 'animation',
  'layout_shift', 'longtask', 'console_error',
]).array();

export const focusSetInputSchema = z.object({
  session_id: sessionIdSchema,
  targets: focusTargetSchema.array().min(1),
  watch_fields: watchFieldsSchema.optional(),
});

export const focusAddInputSchema = z.object({
  session_id: sessionIdSchema,
  targets: focusTargetSchema.array().min(1),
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
});

export const pageActionInputSchema = z.object({
  session_id: sessionIdSchema,
  action: z.enum(['click', 'hover', 'type', 'scroll', 'keydown']),
  selector: z.string().optional().describe('目标元素选择器'),
  value: z.string().optional().describe('type 动作的输入值'),
  scrollX: z.number().optional().describe('scroll 水平偏移'),
  scrollY: z.number().optional().describe('scroll 垂直偏移'),
  key: z.string().optional().describe('keydown 动作的按键'),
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
