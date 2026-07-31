/**
 * 工具函数单元测试
 */
import { describe, it, expect } from 'vitest';
import { safeStringify, safeParse } from '../../src/utils/json.js';
import { generateSessionId, generateEventId, generateAnomalyId } from '../../src/utils/ids.js';
import { unixTimeMs, formatTimestamp, elapsedMs } from '../../src/utils/time.js';

describe('JSON 工具', () => {
  it('safeStringify 应处理循环引用', () => {
    const obj: any = { name: 'test' };
    obj.self = obj;
    const result = safeStringify(obj);
    expect(result).toContain('[Circular]');
  });

  it('safeStringify 不应把共享对象误判为循环引用', () => {
    const shared = { value: 42 };
    const result = safeStringify({ first: shared, second: shared });
    expect(result).not.toContain('[Circular]');
    expect(JSON.parse(result)).toEqual({ first: { value: 42 }, second: { value: 42 } });
  });

  it('safeStringify 应处理 BigInt', () => {
    const obj = { count: BigInt(42) };
    const result = safeStringify(obj);
    expect(result).toContain('42');
  });

  it('safeParse 应解析有效 JSON', () => {
    const result = safeParse<{ a: number }>('{"a":1}');
    expect(result).toEqual({ a: 1 });
  });

  it('safeParse 无效 JSON 应返回 null', () => {
    const result = safeParse('not json');
    expect(result).toBeNull();
  });
});

describe('ID 生成', () => {
  it('session ID 应以 sess_ 开头', () => {
    expect(generateSessionId()).toMatch(/^sess_/);
  });

  it('event ID 应以 evt_ 开头', () => {
    expect(generateEventId()).toMatch(/^evt_/);
  });

  it('anomaly ID 应以 anm_ 开头', () => {
    expect(generateAnomalyId()).toMatch(/^anm_/);
  });

  it('ID 应唯一', () => {
    const ids = new Set(Array.from({ length: 100 }, () => generateSessionId()));
    expect(ids.size).toBe(100);
  });
});

describe('时间工具', () => {
  it('unixTimeMs 应返回毫秒时间戳', () => {
    const ms = unixTimeMs();
    expect(ms).toBeGreaterThan(0);
    expect(ms).toBeLessThan(Date.now() + 1000);
  });

  it('formatTimestamp 应返回 ISO 字符串', () => {
    const result = formatTimestamp(1700000000000);
    expect(result).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('elapsedMs 应计算差值', () => {
    expect(elapsedMs(1000, 2000)).toBe(1000);
  });
});
