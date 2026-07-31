/**
 * 用真实 MCP stdio 协议测试外部动画项目。
 * 第一个参数为项目目录；未提供时使用仓库内动画 fixture。
 */
import { strict as assert } from 'node:assert';
import { existsSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const projectRoot = resolve(process.argv[2] ?? resolve(repoRoot, 'tests', 'fixtures'));
const pageFile = resolve(projectRoot, 'index.html');

function wait(ms: number): Promise<void> {
  return new Promise(resolvePromise => setTimeout(resolvePromise, ms));
}

function dataOf(result: any): any {
  return result?.structuredContent?.data;
}

async function main(): Promise<void> {
  assert.ok(existsSync(pageFile), `测试项目入口不存在：${pageFile}`);

  const env = Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  );
  env.DELTA_SCOPE_DEV = '1';
  env.DELTA_SCOPE_LOG_LEVEL = 'warn';

  const client = new Client({ name: 'delta-scope-sample-smoke', version: '1.0.0' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [resolve(repoRoot, 'bin', 'delta-scope.js'), '--dev'],
    cwd: repoRoot,
    env,
    stderr: 'pipe',
  });
  transport.stderr?.on('data', () => {});

  let sessionId: string | undefined;
  try {
    await client.connect(transport);

    const created = await client.callTool({ name: 'session_create', arguments: { headless: true } });
    sessionId = dataOf(created).session_id;
    assert.match(sessionId, /^sess_/);

    await client.callTool({
      name: 'page_open',
      arguments: { session_id: sessionId, url: pathToFileURL(pageFile).href },
    });

    const focus = await client.callTool({
      name: 'focus_set',
      arguments: {
        session_id: sessionId,
        targets: [{ mode: 'selector', selector: '#scene' }],
        watch_fields: ['rect', 'style.opacity', 'style.transform', 'animation'],
      },
    });
    const focusData = dataOf(focus);
    const expandedSelectors = (focusData.expandedNodes ?? [])
      .map((node: { selector?: string }) => node.selector)
      .filter((selector: unknown): selector is string => typeof selector === 'string');
    assert.ok(expandedSelectors.length <= 20, `SVG 聚焦扩展过大：${expandedSelectors.length}`);
    assert.ok(
      expandedSelectors.every(selector => !/(^|[ >])(?:defs|stop|linearGradient|radialGradient)(?:[ >]|:|$)/i.test(selector)),
      `SVG 聚焦不应包含 defs/渐变细节：${expandedSelectors.join(', ')}`,
    );

    await client.callTool({
      name: 'timeline_start',
      arguments: { session_id: sessionId, sampling: { fps: 60 } },
    });
    await client.callTool({ name: 'page_action', arguments: { session_id: sessionId, action: 'keydown', key: 'Space' } });
    await wait(900);

    const sample = await client.callTool({ name: 'timeline_sample', arguments: { session_id: sessionId } });
    assert.ok(dataOf(sample).events.length > 0, 'MCP 60fps 时间窗应返回原始动画或 rrweb 事件');

    const stopped = await client.callTool({ name: 'timeline_stop', arguments: { session_id: sessionId } });
    assert.equal(dataOf(stopped).status, 'done');

    const delta = await client.callTool({ name: 'timeline_get_delta', arguments: { session_id: sessionId } });
    const semanticEvents = dataOf(delta).semanticEvents;
    assert.ok(Array.isArray(semanticEvents) && semanticEvents.length > 0, 'MCP 应返回语义 delta');
    assert.equal(typeof dataOf(delta).compactSummary, 'string');

    const anomalies = await client.callTool({ name: 'timeline_get_anomalies', arguments: { session_id: sessionId } });
    assert.ok(Array.isArray(dataOf(anomalies).anomalies), 'MCP 应返回异常数组');

    const keyframes = await client.callTool({ name: 'timeline_get_keyframes', arguments: { session_id: sessionId } });
    const frames = dataOf(keyframes).keyframes;
    assert.ok(frames.length >= 2, 'MCP 应至少生成 start/stop 关键帧');
    assert.ok(frames.every((frame: { filePath: string }) => existsSync(frame.filePath) && statSync(frame.filePath).size > 1000));

    const exported = await client.callTool({ name: 'timeline_export_bundle', arguments: { session_id: sessionId } });
    assert.ok(existsSync(dataOf(exported).exportPath));

    console.log(JSON.stringify({
      project: projectRoot,
      expandedNodes: expandedSelectors.length,
      rawEvents: dataOf(sample).events.length,
      semanticEvents: semanticEvents.length,
      anomalies: dataOf(anomalies).anomalies.length,
      keyframes: frames.length,
    }));
  } finally {
    if (sessionId) {
      await client.callTool({ name: 'session_close', arguments: { session_id: sessionId } }).catch(() => {});
    }
    await client.close().catch(() => {});
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
