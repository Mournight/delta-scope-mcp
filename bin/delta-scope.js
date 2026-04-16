#!/usr/bin/env node
/**
 * DeltaScope MCP 启动入口
 * 支持 tsx 直接运行 TS 源码，或运行编译后的 dist/index.js
 */
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(__dirname, '..');

// 优先使用编译产物，否则 fallback 到 tsx 运行源码
const distEntry = resolve(pkgRoot, 'dist', 'index.js');
const srcEntry = resolve(pkgRoot, 'src', 'index.ts');

if (existsSync(distEntry)) {
  // 编译产物存在 → 直接用 node 运行
  import(distEntry);
} else {
  // 无编译产物 → 用 tsx 运行 TS 源码
  const child = spawn('npx', ['tsx', srcEntry], {
    stdio: 'inherit',
    cwd: pkgRoot,
    shell: true,
  });
  child.on('exit', (code) => process.exit(code ?? 0));
}
