/* 小红书网页通道：把「读一篇笔记的正文」交给一个 Python 侧车（`scripts/xhs-reader.py`）。

   为什么不在 Node 里读（11-02 实测）：小红书认的是 **TLS 指纹**。
   同一个 URL、同一个 token、同一秒 ——
     curl 8.7.1（libcurl/SecureTransport）→ 307 跳 /login
     Node 原生 fetch（undici）          → 307 跳 /login
     curl_cffi impersonate=chrome146    → 200，页面里带 noteDetailMap
   改 UA、改 header、换 http 版本都没用，所以这里只能借 Python 那边的握手。
   Python 那份只读 `__INITIAL_STATE__` 里的 desc/title/时间/作者，不用 Cookie、不花额度。

   读得到就是免费；读不到返回 `{ok:false, code}` —— `code` 交给上层决定要不要问用户
   「要不要改用付费通道（TikHub）再读一次」。**不在这里偷偷替换成付费调用**：
   高德之外的第二笔账也是账，不能用户点一下免费按钮就顺手扣掉。 */
/* spawn 只在 Node 侧有（借 Python 的 TLS 指纹）。装进手机时 #runtime 给的是 null，
   isAvailable() 会返回 false —— 界面上那条免费通道自动消失，只剩 TikHub。 */
import {spawn, fs, path, fileURLToPath, env as processEnv} from '#runtime';

const here = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(here, '..', 'scripts', 'xhs-reader.py');
const TIMEOUT = 32000;

/* 解释器：优先用数据目录旁边的 venv（`work/xhs-venv`），可以用 `XHS_PYTHON` 顶掉。
   两处都没有就当这条通道不可用 —— 别去赌系统 python3 里有没有 curl_cffi。 */
function interpreter(dataDir) {
  if (processEnv.XHS_PYTHON) return processEnv.XHS_PYTHON;
  if (!dataDir) return '';
  const venv = path.resolve(dataDir, '..', 'xhs-venv', 'bin', 'python3');
  return fs.existsSync(venv) ? venv : '';
}

function stateFile(dataDir) {
  return dataDir ? path.resolve(dataDir, '..', 'xhs-venv', '.fingerprint') : '';
}

export function xhsWebReady({dataDir} = {}) {
  const python = interpreter(dataDir);
  return Boolean(python && fs.existsSync(SCRIPT) && fs.existsSync(python));
}

export function readXhsWeb(url, {dataDir, signal} = {}) {
  const python = interpreter(dataDir);
  if (!python || !fs.existsSync(SCRIPT)) {
    return Promise.resolve({ok: false, code: 'unavailable', reason: '免费通道还没装好'});
  }
  const state = stateFile(dataDir);
  let cached = '';
  try {
    cached = state ? fs.readFileSync(state, 'utf8').trim() : '';
  } catch {
    cached = '';
  }
  return new Promise(resolve => {
    let done = false;
    const finish = result => {
      if (done) return;
      done = true;
      resolve(result);
    };
    let child;
    try {
      child = spawn(python, [SCRIPT], {stdio: ['pipe', 'pipe', 'pipe']});
    } catch (error) {
      finish({ok: false, code: 'unavailable', reason: error.message});
      return;
    }
    const out = [];
    const err = [];
    const timer = setTimeout(() => {
      /* 超时也得给个结论：卡在半路时界面不能一直转圈。 */
      try { child.kill('SIGKILL'); } catch {}
      finish({ok: false, code: 'network', reason: '读得太久，没等到回话'});
    }, TIMEOUT);
    const abort = () => {
      try { child.kill('SIGKILL'); } catch {}
      finish({ok: false, code: 'network', reason: '这一次先不读了'});
    };
    signal?.addEventListener?.('abort', abort, {once: true});
    child.stdout.on('data', chunk => out.push(chunk));
    child.stderr.on('data', chunk => err.push(chunk));
    child.on('error', error => {
      clearTimeout(timer);
      finish({ok: false, code: 'unavailable', reason: error.message});
    });
    child.on('close', () => {
      clearTimeout(timer);
      signal?.removeEventListener?.('abort', abort);
      const text = Buffer.concat(out).toString('utf8').trim();
      const log = Buffer.concat(err).toString('utf8').trim();
      if (log) console.warn('[xhs]', log.split('\n').slice(-3).join(' | '));
      /* stdout 只该有一行 JSON。脚本真崩了（traceback）时把最后一行捞出来看一眼，
         解不开就当「这条通道这次没成」，绝不把 stderr 里的英文丢给用户。 */
      const line = text.split('\n').filter(Boolean).pop() || '';
      let parsed = null;
      try { parsed = JSON.parse(line); } catch {}
      if (!parsed) return finish({ok: false, code: 'network', reason: '免费通道没给出结果'});
      if (parsed.ok && parsed.note) return finish({ok: true, note: parsed.note});
      finish({ok: false, code: parsed.code || 'network', reason: parsed.reason || '没读到'});
    });
    child.stdin.end(JSON.stringify({url, timeout: 22, cached, state}));
  });
}
