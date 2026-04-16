/**
 * 高精度时间戳工具
 */

/** 获取毫秒级高精度时间戳（performance.now 基准） */
export function highResTimeMs(): number {
  return performance.now();
}

/** 获取 Unix 时间戳（毫秒） */
export function unixTimeMs(): number {
  return Date.now();
}

/** 格式化时间戳为 ISO 字符串 */
export function formatTimestamp(ms: number): string {
  return new Date(ms).toISOString();
}

/** 计算两个时间戳之间的毫秒差 */
export function elapsedMs(start: number, end: number): number {
  return Math.round(end - start);
}
