/**
 * L1 聚焦属性追踪
 * - intervalMs > 16: setInterval 轮询模式
 * - intervalMs <= 16: requestAnimationFrame 逐帧模式（真正 60fps）
 */
import { sendToHost } from './bridge.js';

let stopFn: (() => void) | null = null;
const observedSelectors: Map<string, string[]> = new Map(); // selector -> watchFields
const FRAME_INTERVAL_MS = 1000 / 60;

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
      } else if (field === 'animation') {
        const animations = document.getAnimations
          ? document.getAnimations()
            .filter(animation => (animation.effect as any)?.target === el)
            .map(animation => ({
              name: (animation as any).animationName ?? animation.id ?? 'unknown',
              state: animation.playState,
              currentTime: typeof animation.currentTime === 'number' ? animation.currentTime : 0,
            }))
          : [];
        current[field] = JSON.stringify(animations);
      }
    }

    return current;
  } catch {
    return null;
  }
}

/**
 * 对比前后状态，只发送变化
 */
function diffAndSend(prevState: Map<string, Record<string, string>>): void {
  for (const [selector, fields] of observedSelectors) {
    try {
      const current = collectCurrentState(selector, fields);
      if (!current) continue;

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
 * intervalMs 接近 60fps 帧间隔时使用 requestAnimationFrame 逐帧模式
 */
export function startFocusObserver(intervalMs: number = 100): void {
  if (stopFn !== null) return;

  const prevState = new Map<string, Record<string, string>>();

  // 初始化当前状态
  for (const [selector, fields] of observedSelectors) {
    const current = collectCurrentState(selector, fields);
    if (current) {
      prevState.set(selector, current);
    }
  }

  if (intervalMs <= FRAME_INTERVAL_MS + 0.01) {
    // ── 逐帧模式：requestAnimationFrame ──
    let rafId: number;
    let running = true;

    function tick() {
      if (!running) return;
      diffAndSend(prevState);
      rafId = requestAnimationFrame(tick);
    }

    rafId = requestAnimationFrame(tick);
    stopFn = () => {
      running = false;
      cancelAnimationFrame(rafId);
      stopFn = null;
      sendToHost('focus/stopped', {});
    };
    sendToHost('focus/started', { interval: 'rAF', mode: 'frame' });
  } else {
    // ── 轮询模式：setInterval ──
    const id = window.setInterval(() => diffAndSend(prevState), intervalMs);
    stopFn = () => {
      clearInterval(id);
      stopFn = null;
      sendToHost('focus/stopped', {});
    };
    sendToHost('focus/started', { interval: intervalMs, mode: 'polling' });
  }
}

/**
 * 停止轮询
 */
export function stopFocusObserver(): void {
  if (stopFn !== null) {
    stopFn();
  }
}
