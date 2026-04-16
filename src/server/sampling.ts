/**
 * Sampling 能力协商 + requestSampling 封装
 * 仅当宿主声明支持 Sampling 且用户允许时才启用
 */
import { createModuleLogger } from '../utils/logger.js';

const log = createModuleLogger('sampling');

export interface SamplingOptions {
  messages: Array<{ role: 'user' | 'assistant'; content: { type: 'text'; text: string } }>;
  maxTokens: number;
  systemPrompt?: string;
}

/**
 * 尝试通过宿主模型生成 sampling summary
 * 如果宿主不支持 Sampling，返回 null
 * 
 * 注意：实际调用需要通过 McpServer 底层 Server 实例的 createMessage 方法
 * 此函数作为类型安全的封装入口
 */
export async function requestSampling(
  _options: SamplingOptions,
): Promise<string | null> {
  try {
    log.debug('尝试请求 sampling summary...');
    // TODO: 在 tool handler 中通过 server.server.request() 实现
    return null;
  } catch (error) {
    log.warn('Sampling 请求失败: %s', error instanceof Error ? error.message : String(error));
    return null;
  }
}

/**
 * 检查宿主是否支持 Sampling 能力
 * 需要在 tool handler 中结合 extra 参数判断
 */
export function isSamplingSupported(): boolean {
  // TODO: 通过 server 的 clientCapabilities 判断
  return false;
}
