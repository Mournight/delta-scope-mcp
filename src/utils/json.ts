/**
 * JSON / NDJSON 序列化工具
 */
import { createWriteStream, createReadStream, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { Readable } from 'node:stream';

/** 安全 JSON.stringify，处理循环引用和 BigInt */
export function safeStringify(value: unknown, indent?: number): string {
  // 只记录当前递归路径，避免把不同字段共享的对象误判为循环引用。
  const ancestors: object[] = [];
  return JSON.stringify(value, function replacer(this: object, _key, val) {
    if (typeof val === 'bigint') return Number(val);
    if (typeof val === 'object' && val !== null) {
      while (ancestors.length > 0 && ancestors[ancestors.length - 1] !== this) {
        ancestors.pop();
      }
      if (ancestors.includes(val)) return '[Circular]';
      ancestors.push(val);
    }
    return val;
  }, indent);
}

/** 安全 JSON.parse，返回 null 而非抛异常 */
export function safeParse<T = unknown>(text: string): T | null {
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/** 将记录追加写入 NDJSON 文件 */
export async function appendNdjsonLine(filePath: string, record: unknown): Promise<void> {
  mkdirSync(dirname(filePath), { recursive: true });
  const line = safeStringify(record) + '\n';
  const { appendFile } = await import('node:fs/promises');
  await appendFile(filePath, line, 'utf-8');
}

/** 批量追加 NDJSON 行 */
export async function appendNdjsonLines(filePath: string, records: unknown[]): Promise<void> {
  if (records.length === 0) return;
  mkdirSync(dirname(filePath), { recursive: true });
  const lines = records.map(r => safeStringify(r)).join('\n') + '\n';
  const { appendFile } = await import('node:fs/promises');
  await appendFile(filePath, lines, 'utf-8');
}

/** 读取 NDJSON 文件，逐行解析 */
export async function* readNdjsonLines<T = unknown>(filePath: string): AsyncGenerator<T> {
  const { readFile } = await import('node:fs/promises');
  const content = await readFile(filePath, 'utf-8');
  for (const line of content.split('\n')) {
    if (line.trim()) {
      const parsed = safeParse<T>(line);
      if (parsed !== null) yield parsed;
    }
  }
}
