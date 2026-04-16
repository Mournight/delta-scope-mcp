/**
 * esbuild 构建脚本：将 inject TS 打包为浏览器端 IIFE bundle
 */
import { build } from 'esbuild';

await build({
  entryPoints: ['src/runtime/inject/bootstrap.ts'],
  bundle: true,
  format: 'iife',
  globalName: '__deltaScope',
  outfile: 'dist/inject-bundle.js',
  platform: 'browser',
  target: 'es2020',
  // rrweb 会被打包进 bundle（浏览器端需要）
  external: [],
  minify: false,
  sourcemap: true,
});

console.log('inject-bundle.js 构建完成');
