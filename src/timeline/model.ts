/**
 * Window 数据模型定义
 * 所有分析围绕时间窗（Window）进行
 */

/** 原始采集事件 */
export interface RawEvent {
  id: string;
  timestamp: number;
  source: 'rrweb' | 'focus-observer' | 'animation' | 'perf' | 'cdp' | 'action' | 'log';
  type: string;
  data: unknown;
}

/** 语义事件类型 — 模型主消费通道 */
export type SemanticEventType =
  | 'node_mounted' | 'node_unmounted'
  | 'visibility_changed' | 'rect_changed' | 'style_changed' | 'text_changed'
  | 'entered_viewport' | 'scroll_changed'
  | 'animation_started' | 'animation_progressed' | 'animation_finished'
  | 'layout_shift_detected' | 'longtask_detected'
  | 'overlay_appeared' | 'overlap_detected'
  | 'user_action'
  | 'stable';

/** 语义事件 */
export interface SemanticEvent {
  id: string;
  type: SemanticEventType;
  timestamp: number;
  selector: string | null;
  data: Record<string, unknown>;
}

/** 异常 */
export interface Anomaly {
  type: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  confidence: number;
  title: string;
  evidenceEventIds: string[];
  details: Record<string, unknown>;
  likelyReason: string;
  fixHints: string[];
}

/** 时间窗 */
export interface TimelineWindow {
  id: string;
  sessionId: string;
  focusId: string | null;
  startTime: number;
  endTime: number | null;
  status: 'recording' | 'compiling' | 'done' | 'failed';
  error?: string;
  baseSnapshotRef: string;
  rawEvents: RawEvent[];
  semanticEvents: SemanticEvent[];
  anomalies: Anomaly[];
  keyframeRefs: string[];
  summary: string | null;
}
