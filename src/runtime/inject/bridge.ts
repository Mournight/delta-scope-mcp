/**
 * 页面↔主进程通信桥
 * 通过 CDP Runtime.addBinding 暴露的全局函数发送消息
 */
declare global {
  interface Window {
    __deltaScopeBridge?: (payload: string) => void;
  }
}

/** 通过 bridge 发送消息到主进程 */
export function sendToHost(channel: string, data: unknown): void {
  const payload = JSON.stringify({ channel, data, ts: Date.now() });
  if (window.__deltaScopeBridge) {
    window.__deltaScopeBridge(payload);
  }
}

/** 注册 bridge 回调（由主进程注入后调用） */
export function initBridge(): void {
  // bridge 函数由主进程通过 CDP Runtime.addBinding 注入
  // 此处仅确保全局对象存在
  if (!window.__deltaScopeBridge) {
    window.__deltaScopeBridge = () => {};
  }
}
