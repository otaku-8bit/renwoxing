/* 浏览器里没有 Node 内置模块。
   有些依赖（@ai-sdk/provider-utils 的 safe-node-fetch、node-fetch、https-proxy-agent）
   在模块初始化阶段就写 `class Agent extends http.Agent` —— 哪怕这段代码在浏览器里
   永远不会被调用，只要 http 被换成一个空对象，构造类的那一行就会抛
   「Class extends value undefined」，整个 chunk 起不来。

   所以这里给它们一个形状正确的空壳：有名有姓的类，能当基类，真被调用时才报错。
   真正的网络请求走浏览器的 fetch，不经过这些。 */

class NodeOnly {
  constructor() {
    throw new Error('这个能力只存在于 Node 端（浏览器里没有内置网络/文件模块）');
  }
}

/* node-fetch / undici / https-proxy-agent 的 Agent 会被继承，必须是个真类。 */
export class Agent {
  constructor(options) { this.options = options; }
  destroy() {}
  close() {}
}

export const globalAgent = new Agent();
export const createServer = () => new NodeOnly();
export const request = () => new NodeOnly();
export const get = () => new NodeOnly();
export const connect = () => new NodeOnly();
export class Server extends NodeOnly {}
export class IncomingMessage {}
export class ClientRequest extends NodeOnly {}
export class Socket extends NodeOnly {}
export const lookup = () => new NodeOnly();
export const resolve = () => new NodeOnly();
export const promisify = (fn) => fn;
export const inspect = (value) => String(value);
export const format = (...parts) => parts.join(' ');
export const Readable = class {};
export const Writable = class {};
export const Duplex = class {};
export class TransformStreamShim {}
export const Stream = class {};
export const promises = {};
export const ok = () => {};
export const strictEqual = () => {};
export const deepStrictEqual = () => {};

/* 有些包写 `import assert from 'assert'` 然后直接 assert(...) 调用，
   所以 default 必须是个函数，不能是对象。 */
function nodeStubDefault() {}
Object.assign(nodeStubDefault, {
  Agent, globalAgent, createServer, request, get, connect,
  Server, IncomingMessage, ClientRequest, Socket, lookup, resolve,
  promisify, inspect, format, Readable, Writable, Duplex, Stream, promises,
  ok, strictEqual, deepStrictEqual,
});

export default nodeStubDefault;
