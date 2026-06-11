/**
 * 注入入口：初始化各子模块 + 建立 bridge
 * 由 esbuild 打包为 IIFE bundle 注入浏览器
 */
import { initBridge, sendToHost } from './bridge.js';
import { startRrwebRecording, stopRrwebRecording } from './rrweb-recorder.js';
import { startFocusObserver, stopFocusObserver, addFocusTargets, clearFocusTargets } from './focus-observer.js';
import { startAnimationSampling, stopAnimationSampling } from './animations.js';
import { startPerfObserver, stopPerfObserver } from './perf.js';

interface SamplingConfig {
  focus?: number;
  animation?: number;
  scroll?: number;
}

const DEFAULT_SAMPLING: Required<SamplingConfig> = {
  focus: 100,
  animation: 200,
  scroll: 100,
};

/**
 * 初始化 DeltaScope 注入脚本
 */
function bootstrap(): void {
  initBridge();
  sendToHost('bootstrap/ready', { timestamp: Date.now() });

  // 暴露控制接口到全局，供主进程通过 CDP 调用
  (window as any).__deltaScope = {
    startRecording: async (config?: SamplingConfig) => {
      const sampling = { ...DEFAULT_SAMPLING, ...config };
      await startRrwebRecording(sampling.scroll);
      startFocusObserver(sampling.focus);
      startAnimationSampling(sampling.animation);
      startPerfObserver();
      sendToHost('recording/started', { sampling });
    },
    stopRecording: () => {
      stopRrwebRecording();
      stopFocusObserver();
      stopAnimationSampling();
      stopPerfObserver();
    },
    addFocusTargets,
    clearFocusTargets,
  };
}

bootstrap();
