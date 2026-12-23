/* 运行时适配层 · Node 这一侧。
   应用主体（server.js 与 lib/ 里的模块）不直接 import node: 内置模块，
   一律从这里拿；打包进 WebView 时换成 lib/runtime/web.js（package.json 的 imports 条件）。
   两边导出同一组名字，调用处一个字都不用改。 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID, createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';

export { http, fs, path, fileURLToPath, randomUUID, createHash, DatabaseSync, spawn };

/* 浏览器里没有 Python 侧车，也没有真文件系统。Node 这边都为真。 */
export const isServer = true;

export const env = process.env;

/* 数据库开在哪、媒体文件存哪：Node 读环境变量，默认落在项目外（见 server.js 注释）。
   浏览器里由启动脚本注入，这里只留同样的形状。 */
export function resolveDataDir(root) {
  return process.env.DATE_AGENT_DATA_DIR || path.resolve(root, '../data');
}

/* 让 Node 端 ./xxx 这种相对路径解析、以及 createReadStream 这类服务保持原样。 */
export const statics = fs;
