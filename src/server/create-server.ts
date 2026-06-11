/**
 * McpServer 实例化 + capabilities 声明
 */
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { createModuleLogger } from '../utils/logger.js';

const log = createModuleLogger('server');

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(resolve(__dirname, '../../package.json'), 'utf-8'));
const VERSION = pkg.version as string;
const NAME = pkg.name as string;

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
        '⚠️ 关键：所有 selector 参数必须是 CSS 选择器。',
        '',
        '获取 selector 的两种方式：',
        '1. 从 page_map / element_search 返回结果中直接提取 selector 字段',
        '2. 从目标项目的源码中查找 data-testid、id、class 等属性，构造 CSS 选择器',
        '   例如：读取目标项目模板/组件源码，找到 data-testid="submit-btn" → 用 [data-testid="submit-btn"]',
        '   这些是标准 HTML 属性，React/Vue/Angular/Svelte 等所有框架通用',
        '',
        '优先级：[data-testid="xxx"] > #id > .class > tag',
        '',
        '标准工作流：',
        '1. session_create → 创建浏览器会话',
        '2. page_open → 打开目标页面',
        '3. page_map → 获取页面结构图谱（从返回结果中提取 selector）',
        '4. 如果 page_map 返回的 selector 不够精确，读取目标项目源码找到准确的 data-testid 或 id',
        '5. focus_set → 设置聚焦目标（targets 中传入 selector）',
        '6. timeline_start → 开始录制',
        '7. page_action → 执行动作（selector 从 page_map 或目标项目源码获取）',
        '8. timeline_stop → 停止录制并编译',
        '9. timeline_get_delta → 获取语义增量',
        '10. timeline_get_anomalies → 获取异常列表',
      ].join('\n'),
    },
  );

  log.info('McpServer 实例创建完成: %s v%s', NAME, VERSION);
  return server;
}

export { VERSION, NAME };
