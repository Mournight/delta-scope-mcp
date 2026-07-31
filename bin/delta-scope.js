#!/usr/bin/env node
/**
 * DeltaScope MCP 启动入口
 * 发布版 → 直接运行 dist/index.js
 * 开发版（--dev 或 DELTA_SCOPE_DEV=1）→ 运行 src/index.ts
 */
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(__dirname, '..');
const distEntry = resolve(pkgRoot, 'dist', 'index.js');
const srcEntry = resolve(pkgRoot, 'src', 'index.ts');
const development = process.env.DELTA_SCOPE_DEV === '1' || process.argv.includes('--dev');

function startSourceProcess() {
  if (!existsSync(srcEntry)) {
    console.error(`找不到源码入口: ${srcEntry}`);
    process.exit(1);
  }

  const child = spawn(process.execPath, ['--import', 'tsx/esm', srcEntry], {
    stdio: 'inherit',
    cwd: pkgRoot,
    shell: false,
    env: {
      ...process.env,
      ...(development ? { DELTA_SCOPE_DEV: '1' } : {}),
    },
  });
  child.on('error', (error) => {
    console.error(`无法启动源码服务: ${error.message}`);
    process.exit(1);
  });
  child.on('exit', (code) => process.exit(code ?? 0));
}

if (development) {
  startSourceProcess();
} else if (existsSync(distEntry)) {
  await import(pathToFileURL(distEntry).href);
} else {
  // 没有编译产物时使用源码启动，但不强行打开开发态热更新。
  startSourceProcess();
}
