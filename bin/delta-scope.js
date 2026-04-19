#!/usr/bin/env node
/**
 * DeltaScope MCP 启动入口
 * npm 安装版 → 直接运行 dist/index.js
 * 开发版（无 dist）→ fallback 到 tsx 运行 src/index.ts
 */
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(__dirname, '..');
const distEntry = resolve(pkgRoot, 'dist', 'index.js');

if (existsSync(distEntry)) {
  await import(pathToFileURL(distEntry).href);
} else {
  // 开发模式：无编译产物时用 tsx 运行 TS 源码
  const srcEntry = resolve(pkgRoot, 'src', 'index.ts');
  const child = spawn('npx', ['tsx', srcEntry], {
    stdio: 'inherit',
    cwd: pkgRoot,
    shell: true,
  });
  child.on('exit', (code) => process.exit(code ?? 0));
}
