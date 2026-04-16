/**
 * 统一注册所有 MCP resources
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { createModuleLogger } from '../utils/logger.js';
import { sessionManager } from '../session/session-manager.js';
import { VERSION, NAME } from './create-server.js';

const log = createModuleLogger('register-resources');

export function registerResources(server: McpServer): void {
  // deltascope://status — 服务状态
  server.registerResource('status', 'deltascope://status', {
    description: 'DeltaScope 服务状态',
    mimeType: 'application/json',
  }, async (uri) => {
    const data = {
      name: NAME,
      version: VERSION,
      status: 'running',
      uptime: Math.round(process.uptime()),
      activeSessions: sessionManager.activeCount,
    };
    return {
      contents: [{ uri: uri.href, text: JSON.stringify(data, null, 2) }],
    };
  });

  // 动态资源模板需要在 session 存在时才能读取
  // 以下资源在阶段 13 完整实现

  log.info('所有 resources 注册完成');
}
