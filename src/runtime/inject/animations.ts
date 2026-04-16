/**
 * document.getAnimations() 周期采样
 * 追踪 CSS 动画和 Web Animations API 动画
 */
import { sendToHost } from './bridge.js';

let intervalId: number | null = null;

export interface AnimationSample {
  name: string;
  targetSelector: string | null;
  playState: string;
  currentTime: number;
  duration: number;
  delay: number;
}

/**
 * 启动动画采样
 */
export function startAnimationSampling(intervalMs: number = 200): void {
  if (intervalId !== null) return;

  intervalId = window.setInterval(() => {
    try {
      if (!document.getAnimations) return;

      const anims = document.getAnimations();
      const samples: AnimationSample[] = [];

      for (const anim of anims.slice(0, 50)) {
        const timing = anim.effect?.getTiming?.();
        const target = (anim.effect as any)?.target as Element | undefined;

        samples.push({
          name: (anim as any).animationName ?? anim.id ?? 'unknown',
          targetSelector: target?.getAttribute('data-testid')
            ? `[data-testid="${target.getAttribute('data-testid')}"]`
            : (target?.id ? `#${target.id}` : null),
          playState: anim.playState,
          currentTime: Number(anim.currentTime ?? 0),
          duration: timing?.duration as number ?? 0,
          delay: timing?.delay as number ?? 0,
        });
      }

      if (samples.length > 0) {
        sendToHost('animation/sample', { count: samples.length, animations: samples });
      }
    } catch {
      // 忽略采样错误
    }
  }, intervalMs);

  sendToHost('animation/started', { interval: intervalMs });
}

/**
 * 停止动画采样
 */
export function stopAnimationSampling(): void {
  if (intervalId !== null) {
    clearInterval(intervalId);
    intervalId = null;
    sendToHost('animation/stopped', {});
  }
}
