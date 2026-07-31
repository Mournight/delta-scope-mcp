/**
 * 通过真实 stdio MCP 验证多组 SVG 聚焦在 60fps 下不会递归采集全部绘图图元。
 * 传入 --pelican 和项目目录时，使用外部鹈鹕样本的真实 SVG 结构。
 */
import { strict as assert } from 'node:assert';
import { existsSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const pelican = args.includes('--pelican');
const projectRoot = resolve(args.find(arg => !arg.startsWith('--')) ?? resolve(repoRoot, 'tests', 'fixtures', 'svg-focus-pressure'));
const pageFile = resolve(projectRoot, 'index.html');
const selectors = pelican
  ? [
    '#scene > g:nth-of-type(8) > g:nth-of-type(1)',
    '#scene > g:nth-of-type(8) > g:nth-of-type(2)',
    '#scene > g:nth-of-type(8) > g:nth-of-type(3)',
    '#scene > g:nth-of-type(8) > g:nth-of-type(4)',
  ]
  : ['#wheel-a', '#wheel-b', '#frame', '#subject'];

function wait(ms: number): Promise<void> {
  return new Promise(resolvePromise => setTimeout(resolvePromise, ms));
}

function dataOf(result: any): any {
  assert.equal(result?.structuredContent?.ok, true, JSON.stringify(result));
  return result.structuredContent.data;
}

async function main(): Promise<void> {
  assert.ok(existsSync(pageFile), `测试项目入口不存在：${pageFile}`);
  const env = Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  );
  env.DELTA_SCOPE_DEV = '1';
  env.DELTA_SCOPE_LOG_LEVEL = 'warn';

  const client = new Client({ name: 'delta-scope-svg-focus-pressure', version: '1.0.0' });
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
    sessionId = dataOf(await client.callTool({ name: 'session_create', arguments: { headless: true } })).session_id;
    dataOf(await client.callTool({
      name: 'page_open',
      arguments: { session_id: sessionId, url: pathToFileURL(pageFile).href },
    }));

    const focus = dataOf(await client.callTool({
      name: 'focus_set',
      arguments: {
        session_id: sessionId,
        targets: selectors.map(selector => ({ mode: 'selector', selector })),
        watch_fields: ['rect', 'style.transform', 'animation'],
      },
    }));
    const expandedSelectors = (focus.expandedNodes ?? [])
      .map((node: { selector?: string }) => node.selector)
      .filter((selector: unknown): selector is string => typeof selector === 'string');
    const maxExpandedNodes = pelican ? 20 : 8;
    assert.ok(expandedSelectors.length <= maxExpandedNodes, `SVG 聚焦扩展过大：${expandedSelectors.length}（上限 ${maxExpandedNodes}）`);
    assert.ok(
      expandedSelectors.every(selector => !/(circle|line|path):nth-of-type/i.test(selector)),
      `SVG 聚焦不应递归包含绘图图元：${expandedSelectors.join(', ')}`,
    );

    const startAt = Date.now();
    dataOf(await client.callTool({
      name: 'timeline_start',
      arguments: { session_id: sessionId, sampling: { fps: 60 } },
    }));
    const startMs = Date.now() - startAt;
    await wait(1000);

    const sample = dataOf(await client.callTool({ name: 'timeline_sample', arguments: { session_id: sessionId } }));
    assert.ok(sample.events.length > 0, '60fps 录制应返回原始事件');

    const stopAt = Date.now();
    dataOf(await client.callTool({ name: 'timeline_stop', arguments: { session_id: sessionId } }));
    const stopMs = Date.now() - stopAt;
    assert.ok(startMs < 10_000, `timeline_start 过慢：${startMs}ms`);
    assert.ok(stopMs < 15_000, `timeline_stop 过慢：${stopMs}ms`);

    const delta = dataOf(await client.callTool({ name: 'timeline_get_delta', arguments: { session_id: sessionId } }));
    const anomalies = dataOf(await client.callTool({ name: 'timeline_get_anomalies', arguments: { session_id: sessionId } }));
    const keyframes = dataOf(await client.callTool({ name: 'timeline_get_keyframes', arguments: { session_id: sessionId } })).keyframes;
    assert.ok(delta.semanticEvents.length > 0, '应生成语义 delta');
    assert.ok(Array.isArray(anomalies.anomalies), '应生成异常数组');
    assert.ok(keyframes.length >= 2, '应生成 start/stop 关键帧');
    assert.ok(keyframes.every((frame: { filePath: string }) => existsSync(frame.filePath) && statSync(frame.filePath).size > 1000));

    console.log(JSON.stringify({
      project: projectRoot,
      pelican,
      expandedNodes: expandedSelectors.length,
      rawEvents: sample.events.length,
      semanticEvents: delta.semanticEvents.length,
      anomalies: anomalies.anomalies.length,
      startMs,
      stopMs,
      keyframes: keyframes.length,
    }));
  } finally {
    if (sessionId) await client.callTool({ name: 'session_close', arguments: { session_id: sessionId } }).catch(() => {});
    await client.close().catch(() => {});
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
