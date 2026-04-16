/**
 * DeltaScope 日志模块
 * 所有日志输出到 stderr，绝不污染 stdout（stdout 用于 MCP JSON-RPC 通信）
 */
import pino from 'pino';

export const logger = pino({
  name: 'delta-scope',
  level: process.env.DELTA_SCOPE_LOG_LEVEL ?? 'info',
  transport: process.env.DELTA_SCOPE_LOG_PRETTY === '1'
    ? { target: 'pino/file', options: { destination: 2 } }
    : undefined,
});

/** 创建子日志器，用于特定模块 */
export function createModuleLogger(module: string) {
  return logger.child({ module });
}
