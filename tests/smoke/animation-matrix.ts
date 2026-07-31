/**
 * 动画专项烟测：验证 60fps 原始采样和 delta 语义压缩。
 */
import { strict as assert } from 'node:assert';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const fixturePath = resolve(repoRoot, 'tests', 'fixtures', 'animation-matrix.html');

function wait(ms: number): Promise<void> {
  return new Promise(resolvePromise => setTimeout(resolvePromise, ms));
}

function dataOf(result: any): any {
  return result?.structuredContent?.data;
}

async function main(): Promise<void> {
  const env = Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  );
  env.DELTA_SCOPE_DEV = '1';
  env.DELTA_SCOPE_LOG_LEVEL = 'warn';

  const client = new Client({ name: 'delta-scope-animation-smoke', version: '1.0.0' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['--import', 'tsx/esm', resolve(repoRoot, 'src', 'index.ts')],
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
    await client.callTool({
      name: 'page_open',
      arguments: { session_id: sessionId, url: pathToFileURL(fixturePath).href },
    });

    const selectors = [
      'css-keyframes', 'css-transition', 'waapi', 'css-infinite', 'waapi-infinite', 'js-raf',
      'react-motion', 'vue-motion', 'svelte-motion', 'svg-rect',
    ].map(testId => `[data-testid="${testId}"]`);
    await client.callTool({
      name: 'focus_set',
      arguments: {
        session_id: sessionId,
        targets: selectors.map(selector => ({ mode: 'selector', selector })),
        watch_fields: ['rect', 'style.opacity', 'style.transform', 'animation'],
      },
    });
    await client.callTool({
      name: 'timeline_start',
      arguments: { session_id: sessionId, sampling: { fps: 60 } },
    });
    await client.callTool({
      name: 'page_action',
      arguments: { session_id: sessionId, action: 'click', selector: '[data-testid="run-all"]' },
    });
    await wait(1150);

    const sample = await client.callTool({ name: 'timeline_sample', arguments: { session_id: sessionId } });
    assert.equal(dataOf(sample).status, 'recording');
    assert.ok(dataOf(sample).events.length > 0);

    const stopped = await client.callTool({ name: 'timeline_stop', arguments: { session_id: sessionId } });
    assert.equal(dataOf(stopped).status, 'done');
    const delta = await client.callTool({ name: 'timeline_get_delta', arguments: { session_id: sessionId } });
    const exported = await client.callTool({ name: 'timeline_export_bundle', arguments: { session_id: sessionId } });
    const bundle = JSON.parse(readFileSync(dataOf(exported).exportPath, 'utf-8')) as any;
    const rawEvents = bundle.timeline.rawEvents as Array<any>;
    const recorderErrors = rawEvents.filter(event =>
      event.source === 'log' && ['error', 'pageerror'].includes(event.type),
    );
    assert.equal(recorderErrors.length, 0, `采集期间不应产生控制台/页面错误: ${JSON.stringify(recorderErrors.slice(0, 3))}`);
    const animationEvents = rawEvents.filter(event => event.source === 'animation' && event.type === 'sample');
    const samples = animationEvents.flatMap(event => event.data?.animations ?? []);
    const samplesBySelector = new Map<string, any[]>();
    for (const sampleItem of samples) {
      const list = samplesBySelector.get(sampleItem.targetSelector) ?? [];
      list.push(sampleItem);
      samplesBySelector.set(sampleItem.targetSelector, list);
    }

    const expectedAnimationSelectors = [
      '[data-testid="css-keyframes"]',
      '[data-testid="css-transition"]',
      '[data-testid="waapi"]',
      '[data-testid="css-infinite"]',
      '[data-testid="waapi-infinite"]',
    ];
    for (const selector of expectedAnimationSelectors) {
      const targetSamples = samplesBySelector.get(selector) ?? [];
      assert.ok(targetSamples.length >= 30, `${selector} 的 60fps 原始样本过少: ${targetSamples.length}`);
      for (let index = 1; index < targetSamples.length; index += 1) {
        assert.ok(targetSamples[index].sampledAt >= targetSamples[index - 1].sampledAt, `${selector} 时间戳倒序`);
      }
    }

    for (const selector of ['[data-testid="css-infinite"]', '[data-testid="waapi-infinite"]']) {
      const targetSamples = samplesBySelector.get(selector) ?? [];
      const progressValues = targetSamples
        .map(sampleItem => sampleItem.progress)
        .filter((value): value is number => typeof value === 'number');
      const iterationValues = targetSamples
        .map(sampleItem => sampleItem.currentIteration)
        .filter((value): value is number => typeof value === 'number');
      assert.ok(progressValues.length >= 30, `${selector} 应保留逐帧 progress: ${progressValues.length}`);
      assert.ok(progressValues.every(value => value >= 0 && value <= 1), `${selector} progress 应在 [0, 1] 内`);
      assert.ok(iterationValues.length >= 30, `${selector} 应提供 currentIteration: ${iterationValues.length}`);
      assert.ok(Math.max(...iterationValues) >= 2, `${selector} 应跨越多个动画迭代: ${Math.max(...iterationValues)}`);
    }

    const rawFocusChanges = rawEvents.filter(event => event.source === 'focus-observer' && event.type === 'change');
    const focusStarted = rawEvents.find(event => event.source === 'log' && event.type === 'focus/started');
    assert.equal(focusStarted?.data?.mode, 'frame', '60fps 焦点观察器应使用 requestAnimationFrame');
    assert.ok(rawFocusChanges.some(event => event.data?.selector === '[data-testid="js-raf"]'), 'JS rAF 应有 focus delta');
    const semanticEvents = dataOf(delta).semanticEvents as Array<any>;
    assert.ok(semanticEvents.some(event => event.type === 'animation_progressed'), 'delta 应保留动画进度语义事件');
    assert.ok(semanticEvents.some(event => event.type === 'style_changed'), 'delta 应保留 JS/CSS 样式变化');
    for (const selector of ['[data-testid="css-infinite"]', '[data-testid="waapi-infinite"]']) {
      const semanticInfinite = semanticEvents.filter(event =>
        event.selector === selector && event.type === 'animation_progressed',
      );
      assert.ok(semanticInfinite.length > 0, `${selector} 的 delta 不应丢失 animation_progressed`);
      assert.ok(semanticInfinite.some(event => typeof event.data.progress === 'number'), `${selector} 的 delta 应保留 progress`);
      assert.ok(semanticInfinite.some(event => (event.data.currentIteration ?? -1) >= 2), `${selector} 的 delta 应保留 currentIteration`);
    }
    assert.ok(animationEvents.length > semanticEvents.filter(event => event.type === 'animation_progressed').length, 'delta 应压缩重复动画样本而不是丢失原始样本');

    console.log(JSON.stringify({
      rawAnimationSamples: samples.length,
      rawAnimationEvents: animationEvents.length,
      rawFocusChanges: rawFocusChanges.length,
      semanticEvents: semanticEvents.length,
      selectorCounts: Object.fromEntries([...samplesBySelector].map(([selector, values]) => [selector, values.length])),
    }, null, 2));
    console.log('动画专项烟测通过：CSS/WAAPI/JS/SVG 与 React/Vue/Svelte DOM/CSS 形态均已执行。');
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
