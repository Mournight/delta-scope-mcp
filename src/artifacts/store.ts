/**
 * 文件系统存储管理
 * 目录创建、读写、索引
 */
import { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { createModuleLogger } from '../utils/logger.js';
import { safeStringify, safeParse, appendNdjsonLine } from '../utils/json.js';

const log = createModuleLogger('store');

export class ArtifactStore {
  private basePath: string;

  constructor(basePath: string) {
    this.basePath = basePath;
    mkdirSync(basePath, { recursive: true });
  }

  /** 确保目录存在 */
  ensureDir(...segments: string[]): string {
    const dir = join(this.basePath, ...segments);
    mkdirSync(dir, { recursive: true });
    return dir;
  }

  /** 写入 JSON 文件 */
  writeJson(...pathAndData: [...string[], unknown]): void {
    const data = pathAndData.pop() as unknown;
    const filePath = join(this.basePath, ...(pathAndData as string[]));
    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(filePath, safeStringify(data, 2), 'utf-8');
  }

  /** 读取 JSON 文件 */
  readJson<T = unknown>(...segments: string[]): T | null {
    const filePath = join(this.basePath, ...segments);
    if (!existsSync(filePath)) return null;
    const content = readFileSync(filePath, 'utf-8');
    return safeParse<T>(content);
  }

  /** 追加 NDJSON 行 */
  async appendNdjson(...pathAndRecord: [...string[], unknown]): Promise<void> {
    const record = pathAndRecord.pop() as unknown;
    const filePath = join(this.basePath, ...(pathAndRecord as string[]));
    await appendNdjsonLine(filePath, record);
  }

  /** 列出目录内容 */
  list(...segments: string[]): string[] {
    const dir = join(this.basePath, ...segments);
    if (!existsSync(dir)) return [];
    return readdirSync(dir);
  }

  /** 获取文件路径 */
  getPath(...segments: string[]): string {
    return join(this.basePath, ...segments);
  }

  /** 检查文件是否存在 */
  exists(...segments: string[]): boolean {
    return existsSync(join(this.basePath, ...segments));
  }
}
