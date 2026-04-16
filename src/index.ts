/**
 * DeltaScope MCP 入口
 * 创建 server + 连接 stdio transport + graceful shutdown
 */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './server/create-server.js';
import { registerTools } from './server/register-tools.js';
import { registerResources } from './server/register-resources.js';
import { sessionManager } from './session/session-manager.js';
import { createModuleLogger } from './utils/logger.js';

const log = createModuleLogger('index');

async function main(): Promise<void> {
  const server = createServer();
  registerTools(server);
  registerResources(server);

  const transport = new StdioServerTransport();
  await server.connect(transport);

  log.info('DeltaScope MCP 服务已启动 (stdio)');

  // graceful shutdown：当 transport 断开时，关闭所有浏览器实例
  const cleanup = async () => {
    log.info('开始 graceful shutdown...');
    await sessionManager.closeAll();
    log.info('Graceful shutdown 完成');
    process.exit(0);
  };

  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
  process.on('SIGHUP', cleanup);

  // MCP transport 断开时也会触发
  process.stdin.on('close', cleanup);
}

main().catch((error) => {
  log.fatal('启动失败: %s', error instanceof Error ? error.message : String(error));
  process.exit(1);
});
