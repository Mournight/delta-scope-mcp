/**
 * McpServer 实例化 + capabilities 声明
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { createModuleLogger } from '../utils/logger.js';

const log = createModuleLogger('server');

const VERSION = '0.1.0';
const NAME = 'delta-scope';

export function createServer(): McpServer {
  const server = new McpServer(
    {
      name: NAME,
      version: VERSION,
    },
    {
      capabilities: {
        logging: {},
        resources: {},
        tools: {},
      },
      instructions: [
        'DeltaScope — 面向文本模型的前端动态调试 MCP',
        '',
        '标准工作流：',
        '1. session_create → 创建浏览器会话',
        '2. page_open → 打开目标页面',
        '3. page_map → 获取页面结构图谱',
        '4. focus_set → 设置聚焦目标',
        '5. timeline_start → 开始录制',
        '6. page_action → 执行动作',
        '7. timeline_stop → 停止录制并编译',
        '8. timeline_get_delta → 获取语义增量',
        '9. timeline_get_anomalies → 获取异常列表',
      ].join('\n'),
    },
  );

  log.info('McpServer 实例创建完成: %s v%s', NAME, VERSION);
  return server;
}

export { VERSION, NAME };
