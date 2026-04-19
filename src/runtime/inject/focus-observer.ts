/**
 * L1 聚焦属性追踪
 * 通过 getComputedStyle() 定时轮询 focus nodes 的样式字段
 * 不使用 MutationObserver（与 rrweb 不重叠）
 */
import { sendToHost } from './bridge.js';

let intervalId: number | null = null;
const observedSelectors: Map<string, string[]> = new Map(); // selector -> watchFields

function collectCurrentState(selector: string, fields: string[]): Record<string, string> | null {
  try {
    const el = document.querySelector(selector);
    if (!el) return null;

    const cs = getComputedStyle(el);
    const current: Record<string, string> = {};
    for (const field of fields) {
      if (field.startsWith('style.')) {
        const prop = field.slice(6);
        current[field] = cs.getPropertyValue(prop) || (cs as any)[prop] || '';
      } else if (field === 'visibility') {
        current[field] = cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0 ? 'visible' : 'hidden';
      } else if (field === 'rect') {
        const rect = el.getBoundingClientRect();
        current[field] = JSON.stringify({ x: rect.x, y: rect.y, width: rect.width, height: rect.height });
      } else if (field === 'scroll') {
        current[field] = JSON.stringify({ top: el.scrollTop, left: el.scrollLeft });
      }
    }

    return current;
  } catch {
    return null;
  }
}

/**
 * 添加观察目标
 */
export function addFocusTargets(selector: string, fields: string[]): void {
  observedSelectors.set(selector, fields);
}

/**
 * 清除所有观察目标
 */
export function clearFocusTargets(): void {
  observedSelectors.clear();
}

/**
 * 启动轮询
 */
export function startFocusObserver(intervalMs: number = 100): void {
  if (intervalId !== null) return;

  const prevState = new Map<string, Record<string, string>>();

  for (const [selector, fields] of observedSelectors) {
    const current = collectCurrentState(selector, fields);
    if (current) {
      prevState.set(selector, current);
    }
  }

  intervalId = window.setInterval(() => {
    for (const [selector, fields] of observedSelectors) {
      try {
        const current = collectCurrentState(selector, fields);
        if (!current) continue;

        // 与上次状态比较，只发送变化
        const prev = prevState.get(selector);
        if (prev) {
          const changes: Record<string, { from: string; to: string }> = {};
          for (const [key, val] of Object.entries(current)) {
            if (prev[key] !== val) {
              changes[key] = { from: prev[key] ?? '', to: val };
            }
          }
          if (Object.keys(changes).length > 0) {
            sendToHost('focus/change', { selector, changes });
          }
        }

        prevState.set(selector, current);
      } catch {
        // 元素可能已卸载
      }
    }
  }, intervalMs);

  sendToHost('focus/started', { interval: intervalMs });
}

/**
 * 停止轮询
 */
export function stopFocusObserver(): void {
  if (intervalId !== null) {
    clearInterval(intervalId);
    intervalId = null;
    sendToHost('focus/stopped', {});
  }
}
