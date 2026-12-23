/* 运行时适配层 · 浏览器 / WebView 这一侧。
   server.js 与 lib/ 只认 #runtime 导出的这几个名字，Node 与手机各给一份实现，
   应用逻辑一行都不用分叉。

   和 Node 那边不完全一样的只有三处，都是环境本身决定的：
   1. 没有真正的文件系统 —— 用内存表 + OPFS 落盘，接口仍是同步的（启动时预载）。
   2. 没有 node:sqlite —— 用 sql.js（wasm），把 prepare/run/all/get 包成同一个形状。
   3. 没有 Python 侧车 —— spawn 给 null，lib/xhsweb.js 的 isAvailable() 自然返回 false。 */

import {createDeviceWrites} from './device-files.js';
import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';

export const isServer = false;

/* 数据目录在手机里是一个虚拟路径：真正的落盘由下面的 fs 管（OPFS）。
   不能靠 process.env 传 —— 打包器会把 `process.env.X = ...` 当成对常量的写入优化掉。 */
export const resolveDataDir = () => '/data';

/* 浏览器里 process 不存在，但 server.js 里有几处 process.env 与 argv。
   启动脚本会先装一个最小的 process 垫片（见 public/native-boot.js）；
   这里只保证 env 一定存在，方便别的地方读。 */
if (!globalThis.process) globalThis.process = { env: {}, argv: [] };
if (!globalThis.process.env) globalThis.process.env = {};
export const env = globalThis.process.env;

export const http = {
  createServer() {
    throw new Error('浏览器里没有 HTTP 服务：请求由 public/native-boot.js 直接投给 handler');
  },
};

export const spawn = null;
export const fileURLToPath = (value) => String(value);
export const randomUUID = () => globalThis.crypto.randomUUID();

/* ---- path：只要 join / dirname / basename / resolve，按 POSIX 语义 ---- */
const norm = (p) => String(p).replace(/\/+/g, '/').replace(/\/$/, '') || '/';
export const path = {
  sep: '/',
  join(...parts) {
    return norm(parts.filter((p) => p !== '' && p != null).join('/'));
  },
  dirname(p) {
    const s = norm(p);
    if (s === '/') return '/';
    const i = s.lastIndexOf('/');
    return i <= 0 ? '/' : s.slice(0, i);
  },
  basename(p) {
    const s = norm(p);
    return s.slice(s.lastIndexOf('/') + 1);
  },
  resolve(...parts) {
    return norm(parts.filter(Boolean).join('/'));
  },
  extname(p) {
    const base = path.basename(p);
    const i = base.lastIndexOf('.');
    return i <= 0 ? '' : base.slice(i);
  },
};

/* ---- createHash：只用到 sha1，且必须同步（webnote.js 的 sourceId 是同步调用） ---- */
const rotl = (x, n) => ((x << n) | (x >>> (32 - n))) >>> 0;
function sha1Hex(bytes) {
  const bitLen = bytes.length * 8;
  const padded = new Uint8Array(Math.ceil((bytes.length + 9) / 64) * 64);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 4, bitLen >>> 0, false);
  view.setUint32(padded.length - 8, Math.floor(bitLen / 4294967296), false);
  let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
  const w = new Uint32Array(80);
  for (let i = 0; i < padded.length; i += 64) {
    for (let j = 0; j < 16; j++) w[j] = view.getUint32(i + j * 4, false);
    for (let j = 16; j < 80; j++) w[j] = rotl(w[j - 3] ^ w[j - 8] ^ w[j - 14] ^ w[j - 16], 1);
    let a = h0, b = h1, c = h2, d = h3, e = h4;
    for (let j = 0; j < 80; j++) {
      let f, k;
      if (j < 20) { f = (b & c) | (~b & d); k = 0x5a827999; }
      else if (j < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
      else if (j < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
      else { f = b ^ c ^ d; k = 0xca62c1d6; }
      const t = (rotl(a, 5) + f + e + k + w[j]) >>> 0;
      e = d; d = c; c = rotl(b, 30); b = a; a = t;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
  }
  return [h0, h1, h2, h3, h4].map((x) => x.toString(16).padStart(8, '0')).join('');
}
export function createHash(algo) {
  if (algo !== 'sha1') throw new Error(`浏览器里只实现了 sha1，收到 ${algo}`);
  const parts = [];
  return {
    update(chunk) { parts.push(String(chunk)); return this; },
    digest(encoding) {
      const hex = sha1Hex(new TextEncoder().encode(parts.join('')));
      if (encoding === 'hex') return hex;
      return Uint8Array.from(hex.match(/../g).map((h) => parseInt(h, 16)));
    },
  };
}

/* ---- fs：同步接口 + 内存表，落盘交给 OPFS，写操作合并后再存 ---- */
const files = new Map(); // 虚拟路径 -> Uint8Array
let persistTimer = null;
let opfsReady = null;
let opfsDir = null;

const keyOf = (p) => norm(p).replace(/^\//, '').replace(/\//g, '__');

async function opfs() {
  if (opfsDir) return opfsDir;
  opfsReady ||= (async () => {
    if (!navigator.storage?.getDirectory) throw new Error('无法打开本机存储');
    const root = await navigator.storage.getDirectory();
    return root.getDirectoryHandle('date-agent', { create: true });
  })();
  opfsDir = await opfsReady;
  return opfsDir;
}

async function writeOne(name, bytes) {
  const dir = await opfs();
  const handle = await dir.getFileHandle(name, {create: true});
  let writable;
  try {
    writable = await handle.createWritable();
    await writable.write(bytes);
    await writable.close();
  } catch (error) {
    try { await writable?.abort(); } catch { /* 句柄已关闭 */ }
    // 首次创建失败时不留下一个无法打开的空库。已提交的非空文件始终保留。
    try {
      if (name === keyOf('/data/app.sqlite') && (await handle.getFile()).size === 0) await removeOne(name);
    } catch { /* 保留原错误 */ }
    throw error;
  }
}
async function removeOne(name) {
  const dir = await opfs();
  try { await dir.removeEntry(name); }
  catch (error) { if (error.name !== 'NotFoundError') throw error; }
}

const writes = createDeviceWrites({write: writeOne, remove: removeOne});
let onWriteError = null;
function schedulePersist(p, bytes) {
  writes.set(keyOf(p), bytes === undefined ? null : () => bytes);
  scheduleBackgroundSave();
}
function scheduleBackgroundSave() {
  // API 回复由 native-boot 等待。此定时器只兜底没有前台请求的后台变动。
  if (onWriteError && persistTimer == null) persistTimer = setTimeout(saveInBackground, 100);
}
export function flushStorage() {
  clearTimeout(persistTimer);
  persistTimer = null;
  return writes.flush();
}
function saveInBackground() {
  void flushStorage().catch(onWriteError);
}

export const fs = {
  existsSync: (p) => files.has(norm(p)),
  mkdirSync() {},
  chmodSync() {},
  readFileSync(p, encoding) {
    const bytes = files.get(norm(p));
    if (!bytes) {
      const error = new Error(`ENOENT: no such file, open '${p}'`);
      error.code = 'ENOENT';
      throw error;
    }
    return encoding ? new TextDecoder().decode(bytes) : bytes;
  },
  writeFileSync(p, data) {
    const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : toBytes(data);
    files.set(norm(p), bytes);
    schedulePersist(p, bytes);
  },
  statSync(p) {
    const bytes = files.get(norm(p));
    if (!bytes) {
      const error = new Error(`ENOENT: no such file, stat '${p}'`);
      error.code = 'ENOENT';
      throw error;
    }
    return { size: bytes.length, isFile: () => true, mtimeMs: Date.now() };
  },
  unlinkSync(p) {
    if (files.delete(norm(p))) schedulePersist(p);
  },
  rmSync(p, options = {}) {
    const target = norm(p);
    if (options.recursive) {
      for (const key of [...files.keys()]) {
        if (key === target || key.startsWith(target + '/')) fs.unlinkSync(key);
      }
    } else fs.unlinkSync(target);
  },
  /* config.js 用「写临时文件再改名」保证不写坏，这里照同样的语义。 */
  renameSync(from, to) {
    const bytes = files.get(norm(from));
    if (bytes) {
      if (norm(from) === norm(to)) return;
      files.set(norm(to), bytes);
      schedulePersist(to, bytes);
      fs.unlinkSync(from);
    }
  },
  writeFile(p, data, cb) { try { fs.writeFileSync(p, data); cb?.(null); } catch (e) { cb?.(e); } },
  /* 只有媒体文件与静态页会走这里；静态页在 WebView 里由系统直接给，不经过本函数。 */
  createReadStream(p, options = {}) {
    const bytes = files.get(norm(p));
    const start = options.start || 0;
    const end = options.end == null ? (bytes ? bytes.length - 1 : -1) : options.end;
    const slice = bytes ? bytes.subarray(start, end + 1) : new Uint8Array();
    return {
      on() { return this; },
      pipe(destination) {
        destination.write?.(slice);
        destination.end?.();
        return destination;
      },
    };
  },
};

function toBytes(value) {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  return new TextEncoder().encode(String(value));
}
export { toBytes };

/* ---- 数据库：把 sql.js 包成 node:sqlite 的样子（exec / prepare().run|all|get） ---- */
let sqlJs = null;

export async function initRuntime() {
  sqlJs = await initSqlJs({ locateFile: () => wasmUrl });
  // 目录为空才是首次启动。读取失败时禁止创建空库覆盖之前的内容。
  const dir = await opfs();
  for await (const [name, handle] of dir.entries()) {
    if (handle.kind !== 'file') continue;
    const file = await handle.getFile();
    const bytes = new Uint8Array(await file.arrayBuffer());
    const target = '/' + name.replace(/__/g, '/');
    if (target === '/data/app.sqlite' && !isDatabase(bytes)) throw new Error('本机数据库无法读取');
    files.set(target, bytes);
  }
  await loadSeed();
}

function isDatabase(bytes) {
  return bytes.length >= 100 && new TextDecoder().decode(bytes.subarray(0, 16)) === 'SQLite format 3\0';
}

/* 首次启动时把打包进 APK 的初始数据读进来 —— 自己用的时候，
   直接把 Mac 上那份库和配置带过去，省得重新开始。
   缺哪个就跳过：开源版装出来就是空库。
   路径用数组拼，避免打包器在构建期就去解析一个可能不存在的文件。 */
async function loadSeed() {
  const seeds = ['app.sqlite', 'agent-settings.json'];
  for (const name of seeds) {
    const target = `/data/${name}`;
    if (files.has(target)) continue;
    let bytes;
    try {
      const seedPath = ['..', 'seed', name].join('/');
      const response = await fetch(new URL(seedPath, import.meta.url));
      if (!response.ok || response.headers.get('content-type')?.includes('text/html')) continue;
      bytes = new Uint8Array(await response.arrayBuffer());
      if (name === 'app.sqlite' && !isDatabase(bytes)) continue;
      if (name.endsWith('.json')) JSON.parse(new TextDecoder().decode(bytes));
    } catch { continue; }
    files.set(target, bytes);
    schedulePersist(target, bytes);
  }
}

class Statement {
  constructor(owner, sql) { this.owner = owner; this.db = owner.raw; this.sql = sql; }
  /* node:sqlite 的 run() 回报 {changes, lastInsertRowid}，sql.js 自己不给 ——
     得补上。地图配额那条 insert 靠 lastInsertRowid 认领自己那一行，
     少了它，紧接着的 update 就会绑到 undefined：sql.js 抛的是一个**字符串**
     （"tried to bind a value of an unknown type"），连 message 都没有，
     所以手机壳里所有找地点、算路线、查天气都只回一句 502 和空对象。 */
  run(...params) {
    this.db.run(this.sql, params);
    const changes = this.db.getRowsModified();
    const result = this.db.exec('select last_insert_rowid() as id');
    const lastInsertRowid = result[0]?.values?.[0]?.[0] ?? 0;
    this.owner.save();
    return { changes, lastInsertRowid };
  }
  all(...params) {
    const rows = [];
    const statement = this.db.prepare(this.sql);
    try {
      statement.bind(params);
      while (statement.step()) rows.push(statement.getAsObject());
    } finally { statement.free(); }
    return rows;
  }
  get(...params) { return this.all(...params)[0]; }
}

export class DatabaseSync {
  constructor(file) {
    if (!sqlJs) throw new Error('数据库引擎还没初始化：先 await initRuntime()');
    this.file = norm(file);
    const saved = files.get(this.file);
    this.raw = saved ? new sqlJs.Database(saved) : new sqlJs.Database();
  }
  exec(sql) {
    this.raw.exec(sql);
    this.save();
  }
  prepare(sql) { return new Statement(this, sql); }
  save() {
    writes.set(keyOf(this.file), () => this.snapshot(), true);
    scheduleBackgroundSave();
  }
  snapshot() {
    if (this.raw) files.set(this.file, this.raw.export());
    return files.get(this.file);
  }
  close() {
    if (!this.raw) return;
    this.snapshot();
    this.raw.close();
    this.raw = null;
  }
}

// 全部数据和库表都打开成功后才开始写。初始化途中失败不会把半成品写回。
export function enableSaving(onError) {
  onWriteError = onError;
  scheduleBackgroundSave();
  addEventListener('pagehide', saveInBackground);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveInBackground();
  });
}

export { files as __files };
