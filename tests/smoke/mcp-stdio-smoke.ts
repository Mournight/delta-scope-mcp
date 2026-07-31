/**
 * 独立 stdio MCP 烟测：验证真实协议、全部工具和开发态工具热更新。
 * 不依赖当前 Codex 会话中的 MCP 连接。
 */
import { strict as assert } from 'node:assert';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readFileSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const fixturePath = resolve(repoRoot, 'tests', 'fixtures', 'demo-app', 'complex.html');
const watchedFile = resolve(repoRoot, 'src', 'server', 'register-tools.ts');
const watchedSchemaFile = resolve(repoRoot, 'src', 'server', 'schemas.ts');

const expectedTools = [
  'version', 'status', 'session_create', 'session_attach', 'session_list', 'session_close',
  'page_open', 'page_reload', 'page_map', 'element_search', 'element_inspect',
  'focus_set', 'focus_add', 'focus_clear', 'focus_preview', 'timeline_start',
  'page_action', 'timeline_stop', 'timeline_sample', 'timeline_get_delta',
  'timeline_get_anomalies', 'timeline_get_keyframes', 'timeline_export_bundle',
].sort();

function wait(ms: number): Promise<void> {
  return new Promise(resolvePromise => setTimeout(resolvePromise, ms));
}

function dataOf(result: any): any {
  return result?.structuredContent?.data;
}

async function expectToolError(
  client: Client,
  name: string,
  args: Record<string, unknown>,
  code: string,
): Promise<void> {
  const result = await client.callTool({ name, arguments: args });
  assert.equal(result.isError, true, `${name} 应返回 MCP 工具错误`);
  assert.equal(result.structuredContent?.ok, false, `${name} 错误结果应包含 ok=false`);
  assert.equal((result.structuredContent as any)?.error?.code, code, `${name} 错误码不正确`);
}

async function main(): Promise<void> {
  const production = process.argv.includes('--prod');
  const env = Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  );
  if (production) env.DELTA_SCOPE_DEV = '0';
  else env.DELTA_SCOPE_DEV = '1';
  env.DELTA_SCOPE_LOG_LEVEL = 'warn';

  let listChangedCount = 0;
  let listChangedError: Error | null = null;
  const client = new Client(
    { name: 'delta-scope-stdio-smoke', version: '1.0.0' },
    {
      listChanged: {
        tools: {
          autoRefresh: false,
          debounceMs: 0,
          onChanged: (error) => {
            listChangedCount += 1;
            if (error) listChangedError = error;
          },
        },
      },
    },
  );
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: production
      ? [resolve(repoRoot, 'dist', 'index.js')]
      : [resolve(repoRoot, 'bin', 'delta-scope.js'), '--dev'],
    cwd: repoRoot,
    env,
    stderr: 'pipe',
  });
  transport.stderr?.on('data', () => {});

  let sessionId: string | undefined;
  try {
    await client.connect(transport);
    const pid = transport.pid;
    assert.ok(pid, 'stdio 服务进程应已启动');
    assert.equal(client.getServerCapabilities()?.tools?.listChanged, !production, '开发态应声明、生产态不应声明 tools.listChanged');

    const listed = await client.listTools();
    const toolNames = listed.tools.map(tool => tool.name).sort();
    assert.deepEqual(toolNames, expectedTools, '工具列表必须完整且无重复');
    assert.ok(listed.tools.every(tool => (tool.description?.length ?? 0) >= 20), '每个工具都应有可执行的说明');
    assert.ok(listed.tools.every(tool => tool.inputSchema.type === 'object'), '每个工具 schema 都应是 object');
    const focusSetTool = listed.tools.find(tool => tool.name === 'focus_set');
    assert.ok(focusSetTool, 'focus_set 必须存在');
    assert.match(focusSetTool.description ?? '', /watch_fields.*全局自动采集/);
    assert.match(focusSetTool.description ?? '', /SVG.*path\/circle\/line/);
    assert.doesNotMatch(focusSetTool.description ?? '', /watch_fields[^。\n]*(layout_shift|longtask|console_error)/);
    const watchFieldEnum = (focusSetTool.inputSchema as any)?.properties?.watch_fields?.items?.enum;
    assert.deepEqual(watchFieldEnum, [
      'visibility', 'rect', 'style.display', 'style.visibility', 'style.opacity',
      'style.transform', 'style.zIndex', 'style.overflow', 'scroll', 'animation',
    ], 'focus_set.watch_fields 只能包含元素字段');
    const timelineStartTool = listed.tools.find(tool => tool.name === 'timeline_start');
    const fpsSchema = (timelineStartTool?.inputSchema as any)?.properties?.sampling?.properties?.fps;
    assert.equal(fpsSchema?.minimum, 1, 'timeline_start.fps 最小值必须为 1');
    assert.equal(fpsSchema?.maximum, 60, 'timeline_start.fps 最大值必须为 60');
    assert.match(timelineStartTool?.description ?? '', /requestAnimationFrame/);
    assert.match(timelineStartTool?.description ?? '', /可观测变化/);

    const deltaTool = listed.tools.find(tool => tool.name === 'timeline_get_delta');
    assert.match(deltaTool?.description ?? '', /animation_started.*animation_progressed.*animation_finished/);
    assert.match(deltaTool?.description ?? '', /style_changed.*rect_changed/);
    assert.match(deltaTool?.description ?? '', /currentIteration/);
    assert.match(deltaTool?.description ?? '', /timeline_export_bundle/);

    const keyframesTool = listed.tools.find(tool => tool.name === 'timeline_get_keyframes');
    assert.match(keyframesTool?.description ?? '', /timeline\.rawEvents/);

    const version = await client.callTool({ name: 'version', arguments: {} });
    assert.equal(dataOf(version).name, 'delta-scope');
    const status = await client.callTool({ name: 'status', arguments: {} });
    assert.equal(dataOf(status).status, 'running');

    const missingSession = 'sess_error_matrix_missing';
    const sessionErrors: Array<[string, Record<string, unknown>]> = [
      ['session_close', { session_id: missingSession }],
      ['page_open', { session_id: missingSession, url: 'http://127.0.0.1:1' }],
      ['page_reload', { session_id: missingSession }],
      ['page_map', { session_id: missingSession }],
      ['element_search', { session_id: missingSession, mode: 'selector', query: '#missing' }],
      ['element_inspect', { session_id: missingSession, selector: '#missing' }],
      ['focus_set', { session_id: missingSession, targets: [{ mode: 'selector', selector: '#missing' }] }],
      ['focus_add', { session_id: missingSession, targets: [{ mode: 'selector', selector: '#missing' }] }],
      ['focus_clear', { session_id: missingSession }],
      ['focus_preview', { session_id: missingSession }],
      ['timeline_start', { session_id: missingSession }],
      ['page_action', { session_id: missingSession, action: 'keydown', key: 'Escape' }],
      ['timeline_stop', { session_id: missingSession }],
      ['timeline_sample', { session_id: missingSession }],
      ['timeline_get_delta', { session_id: missingSession }],
      ['timeline_get_anomalies', { session_id: missingSession }],
      ['timeline_get_keyframes', { session_id: missingSession }],
      ['timeline_export_bundle', { session_id: missingSession }],
    ];
    for (const [name, args] of sessionErrors) {
      await expectToolError(client, name, args, 'SESSION_NOT_FOUND');
    }

    const attachFailure = await client.callTool(
      { name: 'session_attach', arguments: { endpointURL: 'http://127.0.0.1:1' } },
      undefined,
      { timeout: 5000 },
    );
    assert.equal(attachFailure.isError, true, '无效 CDP endpoint 应返回 MCP 工具错误');
    assert.equal((attachFailure.structuredContent as any)?.error?.code, 'SESSION_ATTACH_FAILED');

    const created = await client.callTool({ name: 'session_create', arguments: { headless: true } });
    sessionId = dataOf(created).session_id;
    assert.match(sessionId, /^sess_/);

    const listedSessions = await client.callTool({ name: 'session_list', arguments: {} });
    assert.ok(dataOf(listedSessions).sessions.some((item: any) => item.id === sessionId));

    const fileUrl = pathToFileURL(fixturePath).href;
    const opened = await client.callTool({ name: 'page_open', arguments: { session_id: sessionId, url: fileUrl } });
    assert.match(dataOf(opened).title, /DeltaScope/);
    const reloaded = await client.callTool({ name: 'page_reload', arguments: { session_id: sessionId } });
    assert.equal(dataOf(reloaded).reloaded, true);

    await expectToolError(
      client,
      'focus_add',
      { session_id: sessionId, targets: [{ mode: 'selector', selector: '[data-testid="open-modal-btn"]' }] },
      'FOCUS_NOT_SET',
    );
    await expectToolError(
      client,
      'page_action',
      { session_id: sessionId, action: 'click' },
      'ACTION_ARGUMENT_INVALID',
    );
    await expectToolError(
      client,
      'page_action',
      { session_id: sessionId, action: 'keydown', key: 'Escape' },
      'ACTION_NOT_RECORDING',
    );
    await expectToolError(client, 'timeline_stop', { session_id: sessionId }, 'TIMELINE_STOP_FAILED');
    await expectToolError(client, 'timeline_sample', { session_id: sessionId }, 'TIMELINE_NOT_FOUND');
    await expectToolError(client, 'timeline_get_delta', { session_id: sessionId }, 'TIMELINE_NOT_READY');
    await expectToolError(client, 'timeline_get_anomalies', { session_id: sessionId }, 'TIMELINE_NOT_READY');
    await expectToolError(client, 'timeline_export_bundle', { session_id: sessionId }, 'TIMELINE_NOT_READY');

    const pageMap = await client.callTool({ name: 'page_map', arguments: { session_id: sessionId } });
    assert.ok(dataOf(pageMap).interactives.length > 0);
    assert.ok(dataOf(pageMap).selectorHints.length > 0);

    for (const query of [
      { mode: 'semantic', query: 'button:打开弹窗' },
      { mode: 'selector', query: '[data-testid="open-modal-btn"]' },
      { mode: 'text', query: '打开弹窗' },
      { mode: 'relation', query: '[data-testid="open-modal-btn"]:parent' },
    ]) {
      const result = await client.callTool({ name: 'element_search', arguments: { session_id: sessionId, ...query } });
      assert.ok(dataOf(result).results.length > 0, `${query.mode} 搜索应返回结果`);
      assert.match(dataOf(result).results[0].selector, /^(\[|#|[a-z])/);
    }

    const inspected = await client.callTool({
      name: 'element_inspect',
      arguments: { session_id: sessionId, selector: '[data-testid="open-modal-btn"]' },
    });
    assert.equal(dataOf(inspected).found, true);

    const focus = await client.callTool({
      name: 'focus_set',
      arguments: {
        session_id: sessionId,
        targets: [
          { mode: 'selector', selector: '[data-testid="open-modal-btn"]' },
          { mode: 'selector', selector: '[data-testid="modal-overlay"]' },
          { mode: 'selector', selector: '[data-testid="modal"]' },
        ],
        watch_fields: ['visibility', 'rect', 'style.opacity', 'style.transform', 'animation'],
      },
    });
    assert.equal(dataOf(focus).targets.length, 3);

    const focusAdd = await client.callTool({
      name: 'focus_add',
      arguments: {
        session_id: sessionId,
        targets: [{ mode: 'relation', anchor: '[data-testid="open-modal-btn"]', relation: 'parent' }],
      },
    });
    assert.ok(dataOf(focusAdd).totalTargets >= 4);
    const focusPreview = await client.callTool({ name: 'focus_preview', arguments: { session_id: sessionId } });
    assert.ok(dataOf(focusPreview).expandedNodes.length >= 1);

    const started = await client.callTool({
      name: 'timeline_start',
      arguments: { session_id: sessionId, sampling: { fps: 60 } },
    });
    assert.equal(dataOf(started).status, 'recording');

    const buttonSelector = '[data-testid="open-modal-btn"]';
    await client.callTool({ name: 'page_action', arguments: { session_id: sessionId, action: 'hover', selector: buttonSelector } });
    await client.callTool({ name: 'page_action', arguments: { session_id: sessionId, action: 'click', selector: buttonSelector } });
    await client.callTool({ name: 'page_action', arguments: { session_id: sessionId, action: 'keydown', key: 'Escape' } });
    await client.callTool({ name: 'page_action', arguments: { session_id: sessionId, action: 'click', selector: '[data-testid="tab-2"]' } });
    await client.callTool({ name: 'page_action', arguments: { session_id: sessionId, action: 'type', selector: '[data-testid="search-input"]', value: 'delta' } });
    await client.callTool({ name: 'page_action', arguments: { session_id: sessionId, action: 'scroll', scrollY: 120 } });

    await wait(250);
    const sample = await client.callTool({ name: 'timeline_sample', arguments: { session_id: sessionId } });
    assert.equal(dataOf(sample).status, 'recording');
    assert.ok(dataOf(sample).events.length > 0, '录制中应有原始事件');

    const stopped = await client.callTool({ name: 'timeline_stop', arguments: { session_id: sessionId } });
    assert.equal(dataOf(stopped).status, 'done');

    const delta = await client.callTool({ name: 'timeline_get_delta', arguments: { session_id: sessionId } });
    assert.ok(Array.isArray(dataOf(delta).semanticEvents));
    assert.equal(typeof dataOf(delta).compactSummary, 'string');
    const anomalies = await client.callTool({ name: 'timeline_get_anomalies', arguments: { session_id: sessionId } });
    assert.ok(Array.isArray(dataOf(anomalies).anomalies));
    const keyframes = await client.callTool({ name: 'timeline_get_keyframes', arguments: { session_id: sessionId } });
    assert.ok(dataOf(keyframes).keyframes.length >= 2);
    const exported = await client.callTool({ name: 'timeline_export_bundle', arguments: { session_id: sessionId } });
    assert.ok(dataOf(exported).exportPath);
    const bundle = JSON.parse(readFileSync(dataOf(exported).exportPath, 'utf8')) as any;
    assert.ok(Array.isArray(bundle.anomalies), 'bundle 顶层 anomalies 必须是数组');
    assert.ok(Array.isArray(bundle.timeline?.anomalies), 'bundle.timeline.anomalies 必须是数组');
    assert.equal(bundle.anomalies.length, bundle.timeline.anomalies.length, 'bundle 两处异常列表应保持一致');

    const cleared = await client.callTool({ name: 'focus_clear', arguments: { session_id: sessionId } });
    assert.equal(dataOf(cleared).cleared, true);

    if (!production) {
      const originalStat = statSync(watchedFile);
      const originalSchema = readFileSync(watchedSchemaFile, 'utf8');
      const schemaDescription = "要打开的完整 URL，如 http://localhost:3000 或 https://example.com";
      const hotReloadMarker = `热更新探针_${Date.now()}`;
      const changedSchema = originalSchema.replace(
        schemaDescription,
        `${schemaDescription}。${hotReloadMarker}`,
      );
      assert.notEqual(changedSchema, originalSchema, '热更新测试必须实际修改 schema 描述');
      try {
        writeFileSync(watchedSchemaFile, changedSchema, 'utf8');
        await wait(900);
        assert.equal(transport.pid, pid, '工具热更新不应重启 stdio 服务进程');
        assert.equal(listChangedError, null);
        assert.ok(listChangedCount > 0, '工具源码变化后应收到 tools/list_changed');

        const refreshed = await client.listTools();
        const pageOpenTool = refreshed.tools.find(tool => tool.name === 'page_open');
        const urlDescription = (pageOpenTool?.inputSchema as any)?.properties?.url?.description ?? '';
        assert.match(urlDescription, new RegExp(hotReloadMarker), 'schema 描述应在同一进程内更新');
        const sessionsAfterReload = await client.callTool({ name: 'session_list', arguments: {} });
        assert.ok(
          dataOf(sessionsAfterReload).sessions.some((item: any) => item.id === sessionId),
          '工具热更新后已有浏览器 session 应保持可见',
        );
        const mapAfterReload = await client.callTool({ name: 'page_map', arguments: { session_id: sessionId } });
        assert.ok(dataOf(mapAfterReload).selectorHints.length > 0, '工具热更新后已有 session 应仍可调用 page_map');
      } finally {
        writeFileSync(watchedSchemaFile, originalSchema, 'utf8');
        utimesSync(watchedFile, originalStat.atime, originalStat.mtime);
        await wait(400);
      }
    }
  } finally {
    if (sessionId) {
      await client.callTool({ name: 'session_close', arguments: { session_id: sessionId } }).catch(() => {});
    }
    await client.close().catch(() => {});
  }

  console.log(`MCP stdio ${production ? '生产' : '开发'}烟测通过：23 个工具、完整录制流程${production ? '' : '和无重启 schema 热更新'}均已验证。`);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
