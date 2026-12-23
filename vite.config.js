/* 把同一份 public/ 打成能塞进手机的静态包。
   页面里写的是 `/trip.js` 这种根路径，实际文件在 lib/ 下 —— 靠 lib/static-files.js
   那张表还原，和 Node 服务用的是同一份，不会各写一套。

   Node 版完全不用这个配置：npm start 照旧直接读 public/。 */
import { defineConfig } from 'vite';
import { resolve, dirname } from 'node:path';
import { existsSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { staticFiles } from './lib/static-files.js';

const publicRoot = resolve('public');

/* 页面里既写 `/trip.js`，也有 `./trip.js` 这种相对写法；而真身在 lib/ 下。
   两种情况都按同一张表还原，页面的 import 一个字不改。 */
function legacyPaths() {
  return {
    name: 'legacy-paths',
    enforce: 'pre',
    resolveId(source, importer) {
      if (source.startsWith('//')) return null;
      if (source.startsWith('/')) {
        const target = staticFiles[source];
        return target ? resolve(publicRoot, target) : null;
      }
      if (source.startsWith('.') && importer) {
        /* 文件真的在旁边就交给 Vite，别抢它的活。 */
        if (existsSync(resolve(dirname(importer), source))) return null;
        const asRoot = '/' + source.replace(/^(\.\.?\/)+/, '');
        const target = staticFiles[asRoot];
        if (target) return resolve(publicRoot, target);
      }
      return null;
    },
  };
}

/* 依赖里有些代码在模块初始化时就 `class X extends http.Agent`，
   哪怕浏览器里永远走不到那一步，空对象也会让整个 chunk 抛错。
   统一换成形状正确的空壳（见 lib/runtime/node-builtin-stub.js）。
   判断用内置模块清单，不逐个枚举 —— 漏一个就是整包起不来。 */
function nodeStub() {
  const stub = resolve('lib/runtime/node-builtin-stub.js');
  const builtins = new Set(builtinModules);
  return {
    name: 'node-builtin-stub',
    enforce: 'pre',
    resolveId(source) {
      const bare = source.replace(/^node:/, '');
      return builtins.has(bare) ? stub : null;
    },
  };
}

export default defineConfig(({mode})=>({
  root: publicRoot,
  base: './',
  // static 仅供个人离线预置。普通包无预置，升级仍从设备上的存储读取。
  publicDir: mode==='personal' ? resolve('static') : false,
  resolve: {
    /* 手机壳里没有 node:sqlite / node:fs，统一走浏览器实现。 */
    alias: { '#runtime': resolve('lib/runtime/web.js') },
    conditions: ['browser', 'import', 'default'],
  },
  server: { port: 5199, host: '127.0.0.1', fs: { allow: [resolve('.')] } },
  build: {
    outDir: resolve('dist'),
    emptyOutDir: true,
    target: 'es2022',
    assetsInlineLimit: 0,
    rollupOptions: { output: { manualChunks: undefined } },
  },
  plugins: [nodeStub(), legacyPaths()],
}));
