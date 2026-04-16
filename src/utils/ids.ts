/**
 * 唯一 ID 生成工具
 */
import { randomUUID } from 'node:crypto';

/** 生成会话 ID：sess_xxxx */
export function generateSessionId(): string {
  return `sess_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
}

/** 生成窗口 ID：win_xxxx */
export function generateWindowId(): string {
  return `win_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
}

/** 生成事件 ID：evt_xxxx */
export function generateEventId(): string {
  return `evt_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
}

/** 生成异常 ID：anm_xxxx */
export function generateAnomalyId(): string {
  return `anm_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
}

/** 生成关键帧 ID：kf_xxxx */
export function generateKeyframeId(): string {
  return `kf_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
}
