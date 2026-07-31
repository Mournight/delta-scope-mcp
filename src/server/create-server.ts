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

function isDevelopmentMode(): boolean {
  return process.env.DELTA_SCOPE_DEV === '1';
}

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
        tools: { listChanged: isDevelopmentMode() },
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
        'SVG 聚焦提示：聚焦 <svg> 根节点只展开第一层可见图层；聚焦 SVG 绘图组默认只观察组级变换和关联节点，不递归枚举 path/circle/line。需要单个图元时直接使用它的 selector，或显式使用 relation=children。',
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
        '',
        isDevelopmentMode()
          ? '开发态：工具源码变化会在当前 MCP 进程内热更新，并通过 tools/list_changed 通知客户端；stdio 连接本身不会重启。'
          : '发布态：源码不会在运行中的 npm 进程内热更新，升级版本后需由 MCP 客户端重新启动服务。',
      ].join('\n'),
    },
  );

  log.info('McpServer 实例创建完成: %s v%s', NAME, VERSION);
  return server;
}

/**
 * 在所有高层注册完成后锁定最终的工具列表变更能力。
 * 旧版 SDK 的工具处理器安装会把 listChanged 无条件设为 true，
 * 因此必须在连接传输前用公开 API 再明确写入运行模式。
 */
export function finalizeServerCapabilities(server: McpServer): void {
  server.server.registerCapabilities({
    tools: { listChanged: isDevelopmentMode() },
  });
}

export { VERSION, NAME };
