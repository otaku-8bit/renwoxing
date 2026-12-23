/* 手机壳里的启动层。
   页面还是同一份 public/index.html、同一个 app.js，唯一变的是「请求去哪」：
   原来 fetch('/api/...') 打到 127.0.0.1:4173 的 Node 服务，现在直接交给进程内的 handler。
   app.js 里那 113 处调用一行都不用改 —— 它们从来只认识 fetch。

   两个入口：
   - 装了壳（window.Capacitor 存在）→ 自动启用
   - 在电脑浏览器里调试 → 加 ?native=1
   两者都不满足时本文件立刻退出，Node 版的行为一点不受影响。 */

const nativeParams = new URLSearchParams(location.search);
/* 三个判据任一成立就算原生：Capacitor 的桥对象（Android 额外注入 window.androidBridge）、
   或者显式带 ?native=1 在电脑上调试。都不满足时本文件立刻退出，Node 版行为不受影响。 */
const native = Boolean(globalThis.Capacitor?.isNativePlatform?.())
  || Boolean(globalThis.androidBridge)
  || nativeParams.get('native') === '1';

if (native) startNative();

function startNative() {
  /* server.js 顶层会读 process.env 与 argv；浏览器里没有 process，先给一个最小的。 */
  if (!globalThis.process) {
    globalThis.process = { env: {}, argv: [], platform: 'browser', versions: {} };
  }
  globalThis.process.env.DATE_AGENT_DATA_DIR = '/data';
  /* 手机上没法从 .env 读 key，统一放在「个人 → AI 与地图设置」里存（见 agent/config.js 的 publicConfig）。 */

  /* Buffer 只在两处用到：拼请求体、解 base64。
     返回的 Uint8Array 还要能 toString('utf8')（地图代理那段用它转文本），
     普通的 Uint8Array.toString() 会吐出逗号分隔的数字串，所以补一个解码实现。 */
  const asBytes = (array) => Object.defineProperty(array, 'toString', {
    value(encoding) { return new TextDecoder(encoding || 'utf-8').decode(array); },
    enumerable: false,
    configurable: true,
  });
  globalThis.Buffer ||= {
    concat(list, total) {
      const arrays = list.map((item) => (item instanceof Uint8Array ? item : new Uint8Array(item)));
      const size = total ?? arrays.reduce((sum, item) => sum + item.length, 0);
      const out = new Uint8Array(size);
      let at = 0;
      for (const item of arrays) { out.set(item.subarray(0, Math.max(0, size - at)), at); at += item.length; }
      return asBytes(out);
    },
    from(value, encoding) {
      if (encoding === 'base64') {
        const binary = atob(String(value));
        const out = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
        return asBytes(out);
      }
      return asBytes(new TextEncoder().encode(String(value)));
    },
    byteLength(value) { return new TextEncoder().encode(String(value)).length; },
  };

  // 只把临时缩放后的图片交给本机文字识别。结果在前端拆分，原图、OCR 原文均不写入数据库。
  let ticketPlugin;
  globalThis.__readTransitTicket = async (jpeg) => {
    const {registerPlugin} = await import('@capacitor/core');
    ticketPlugin ||= registerPlugin('TicketOcr');
    const result = await ticketPlugin.recognize({jpeg});
    return result.text || '';
  };
  const nativeFetch = globalThis.fetch.bind(globalThis);
  let ready = null;
  /* patch 立刻生效（app.js 可能下一秒就发请求），真正干活要等引擎起来；
     未就绪的请求先挂在 ready 上，不是拒绝、也不是返回空。 */
  globalThis.fetch = (input, init) => {
    const raw = typeof input === 'string' ? input : (input?.url || String(input));
    const url = new URL(raw, location.href);
    const inApp = url.origin === location.origin;
    if (!inApp || (!url.pathname.startsWith('/api/') && !url.pathname.startsWith('/_AMapService'))) {
      return nativeFetch(input, init);
    }
    ready ||= boot().catch((error) => {
      storageProblem(null);
      throw error;
    });
    return ready.then(async ({handle, flush}) => {
      const response = await dispatch(handle, url, input, init);
      // 写成功的回复只能在设备完成写入后交给 UI。失败时保留这份回复，重试不重复执行请求。
      do {
        if (pendingStorage) await pendingStorage;
        try { await flush(); }
        catch { await storageProblem(flush); }
      } while (pendingStorage);
      return response;
    });
  };

  /* 照片不经过上面这个 fetch：<img src>、背景图、<video> 是 WebView 自己去拿的。
     壳里没有 HTTP 服务，本地服务器只认 dist 里的静态文件，/api/media/<id> 一律 404 ——
     于是旅途页、打卡记录、共同足迹里的照片全成破图（新拍的也一样，存是存进去了）。
     这里把它们也改走进程内 handler：先 fetch 成 blob，再把地址换成 blob: 交给元素。 */
  wireMedia();
}

/* innerHTML 塞进来的元素由解析器直接写 attribute，不经过 JS 属性 setter；
   new Image() 那条路（量卡面横竖、放大看原图）又只走 setter。所以两条都要拦。 */
function wireMedia() {
  const MEDIA_PATH = /^\/api\/(?:media|photos)\//;
  const blobCache = new Map();
  const blobOf = (src) => {
    let pending = blobCache.get(src);
    if (!pending) {
      pending = fetch(src)
        .then((res) => (res.ok ? res.blob() : Promise.reject(new Error(String(res.status)))))
        .then((blob) => URL.createObjectURL(blob))
        .catch(() => '');
      blobCache.set(src, pending);
    }
    return pending;
  };

  const patchSource = (Ctor) => {
    const desc = Object.getOwnPropertyDescriptor(Ctor.prototype, 'src');
    if (!desc?.set) return;
    Object.defineProperty(Ctor.prototype, 'src', {
      configurable: true,
      enumerable: desc.enumerable,
      get() { return desc.get.call(this); },
      set(value) {
        if (typeof value !== 'string' || !MEDIA_PATH.test(value)) { desc.set.call(this, value); return; }
        this.dataset.mediaFrom = value;
        blobOf(value).then((url) => {
          if (!url || this.dataset.mediaFrom !== value) return;
          delete this.dataset.mediaFrom;
          desc.set.call(this, url);
        });
      },
    });
  };
  patchSource(HTMLImageElement);
  patchSource(HTMLVideoElement);

  const upgrade = (el) => {
    if (!el || el.nodeType !== 1) return;
    if (el.tagName === 'IMG' || el.tagName === 'VIDEO' || el.tagName === 'SOURCE') {
      const src = el.getAttribute('src');
      if (src && MEDIA_PATH.test(src) && el.dataset.mediaFrom !== src) {
        /* 先把错地址摘掉：留着它 WebView 会先发一次注定 404 的请求，
           有的地方一见 error 就把图永久藏了（见 journey-map.js 的 error 监听）。 */
        el.dataset.mediaFrom = src;
        el.removeAttribute('src');
        blobOf(src).then((url) => {
          if (!url || el.dataset.mediaFrom !== src) return;
          delete el.dataset.mediaFrom;
          el.setAttribute('src', url);
        });
      }
    }
    const style = el.getAttribute?.('style');
    if (style && style.includes('/api/')) {
      const refs = [...style.matchAll(/url\(\s*(['"]?)(\/api\/[^'")]+)\1\s*\)/g)].filter((m) => MEDIA_PATH.test(m[2]));
      if (refs.length && el.dataset.styleFrom !== style) {
        el.dataset.styleFrom = style;
        Promise.all(refs.map((m) => blobOf(m[2]))).then((urls) => {
          if (el.dataset.styleFrom !== style) return;
          let next = style;
          urls.forEach((url, i) => { if (url) next = next.split(refs[i][2]).join(url); });
          if (next !== style) el.setAttribute('style', next);
        });
      }
    }
  };

  new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'attributes') { upgrade(record.target); continue; }
      for (const node of record.addedNodes) {
        if (node.nodeType !== 1) continue;
        upgrade(node);
        node.querySelectorAll?.('img[src],video[src],source[src],[style]').forEach(upgrade);
      }
    }
  }).observe(document.documentElement, {
    subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'style'],
  });

  document.querySelectorAll('img[src],video[src],source[src],[style]').forEach(upgrade);
}

let pendingStorage = null;
function storageProblem(flush) {
  if (pendingStorage) return pendingStorage;
  const panel = document.createElement('dialog');
  panel.id = 'native-storage';
  panel.setAttribute('aria-labelledby', 'native-storage-title');
  panel.setAttribute('aria-describedby', 'native-storage-hint');
  panel.innerHTML = '<h2 id="native-storage-title"></h2><p id="native-storage-hint" role="status"></p><button type="button" autofocus></button>';
  const title = panel.querySelector('h2');
  const hint = panel.querySelector('p');
  const retry = panel.querySelector('button');
  title.textContent = flush ? '还没存到手机' : '暂时读不到本机记录';
  hint.textContent = flush ? '改动还在当前页面。请先检查手机剩余空间，再重试保存。' : '为保护已有记录，已暂停写入。请检查本机存储后重新打开。';
  retry.textContent = flush ? '重试保存' : '重新打开';
  document.body.append(panel);
  panel.showModal();
  // 系统返回不能让尚未落盘的请求被当成成功。允许收起提示，仍保留可点的重试入口。
  let completed;
  pendingStorage = new Promise(resolve => { completed = resolve; });
  const mini = document.createElement('button');
  mini.type = 'button';
  mini.id = 'native-storage-retry';
  mini.textContent = '重试保存';
  mini.setAttribute('aria-label','改动尚未保存，重试保存');
  const place = () => {
    if (panel.open || !panel.isConnected) return;
    const parent = document.activeElement?.closest?.('dialog[open]') ||
      [...document.querySelectorAll('dialog[open]')].at(-1) || document.body;
    if (mini.parentNode !== parent) parent.append(mini);
  };
  const observer = new MutationObserver(place);
  let busy = false;
  const collapse = () => {
    if (!flush || busy) return;
    panel.close();
    place();
    observer.observe(document.body, {subtree:true, childList:true, attributes:true, attributeFilter:['open']});
  };
  panel.addEventListener('cancel', event => { event.preventDefault(); collapse(); });
  if (flush) {
    const later = document.createElement('button');
    later.type = 'button';
    later.textContent = '稍后再试';
    later.addEventListener('click', collapse);
    panel.append(later);
  }
  const retryNow = async () => {
    if (busy) return;
    if (!flush) { location.reload(); return; }
    busy = retry.disabled = mini.disabled = true;
    try {
      await flush();
      observer.disconnect();
      document.removeEventListener('visibilitychange', resume);
      if (panel.open) panel.close();
      mini.remove(); panel.remove();
      pendingStorage = null;
      completed();
    } catch {
      hint.textContent = '手机仍无法写入。请腾出空间后重试，退出会丢失本次改动。';
      if (!panel.open) { mini.remove(); panel.showModal(); }
      retry.disabled = false;
      retry.focus();
    } finally { busy = retry.disabled = mini.disabled = false; }
  };
  function resume() { if (flush && !document.hidden) void retryNow(); }
  retry.onclick = mini.onclick = retryNow;
  if (flush) document.addEventListener('visibilitychange', resume);
  return pendingStorage;
}

async function boot() {
  const runtime = await import('../lib/runtime/web.js');
  await runtime.initRuntime();
  const { handle } = await import('../server.js');
  runtime.enableSaving(() => storageProblem(runtime.flushStorage));
  document.documentElement.dataset.native = '1';
  void wireBackGesture();
  /* 只在真原生里替换定位：插件的浏览器实现内部还是调 navigator.geolocation，
     在 ?native=1 的调试页上替换等于自己调自己。 */
  if (globalThis.Capacitor?.isNativePlatform?.()) {
    void wireGeolocation();
    void wireTripNotification();
  }
  return {handle, flush: runtime.flushStorage};
}

/* 出行期间在锁屏上挂一条常驻通知。
   安卓不允许第三方应用在锁屏上画自己的界面，通知是唯一「不用打开 app 也能看见」的位置。
   点它直接回到旅途那一页（见页面里的 __openJourney）。

   另一条是出发前的提醒（1002）：排的是绝对时间，到点由系统弹，app 不用在后台。
   点它回到那趟行程的准备清单（见页面里的 __openPacking）。 */
async function wireTripNotification() {
  let LocalNotifications;
  try {
    ({ LocalNotifications } = await import('@capacitor/local-notifications'));
  } catch {
    return;
  }
  const ID = 1001;
  const REMIND_ID = 1002;
  try {
    /* visibility 1 = 锁屏上显示完整内容。有些系统仍按「锁屏通知」的总开关压掉，
       那一层是用户在系统设置里定的，程序改不了。 */
    await LocalNotifications.createChannel({
      id: 'trip',
      name: '出行中',
      description: '正在出行时显示今天走到哪儿',
      importance: 2,
      visibility: 1,
      vibration: false,
    });
    /* 出发前那条要「看得见」：importance 3 才是默认级，2 会被压在通知栏底下一声不响。 */
    await LocalNotifications.createChannel({
      id: 'trip-remind',
      name: '出发前提醒',
      description: '行程开始前两小时提醒看一眼要带的东西',
      importance: 3,
      visibility: 1,
    });
  } catch {
    return;
  }
  await LocalNotifications.addListener('localNotificationActionPerformed', async event => {
    const { id, extra } = event?.notification || {};
    if (Number(id) === REMIND_ID) await globalThis.__openPacking?.(extra?.planId);
    else if (Number(id) === ID) await globalThis.__openJourney?.(extra?.planId);
  });

  /* 权限不在启动时问 —— 一进 app 先弹一个「允许通知」没人知道是干嘛的。
     等到真的进旅途、真的要挂上那一条时再问。 */
  let asked = false;
  const ensurePermission = async () => {
    const state = await LocalNotifications.checkPermissions();
    if (state.display === 'granted') return true;
    if (asked) return false;
    asked = true;
    const next = await LocalNotifications.requestPermissions();
    return next.display === 'granted';
  };

  /* 页面只认这两个动作：显示（同一 id，重复调用就是就地更新）和撤下。 */
  globalThis.__tripNotice = {
    async show({ planId, title, body }) {
      try {
        if (!(await ensurePermission())) return;
        await LocalNotifications.schedule({
          notifications: [{
            id: ID, title, body, extra: { planId },
            channelId: 'trip',
            ongoing: true,
            autoCancel: false,
            schedule: { at: new Date(Date.now() + 300) },
          }],
        });
      } catch { /* 通知发不出去不该影响页面 */ }
    },
    async hide() {
      try { await LocalNotifications.cancel({ notifications: [{ id: ID }] }); } catch { /* 同上 */ }
    },
    /* 出发前两小时那条：时间由页面算好传进来（见 clock.js 的 tripReminderAt）。
       同一 id 再排一次是覆盖，改日期、改出发时间都不会堆出两条。 */
    async remind({ planId, at, title, body }) {
      try {
        if (!(at instanceof Date) || at.getTime() <= Date.now()) return false;
        if (!(await ensurePermission())) return false;
        await LocalNotifications.cancel({ notifications: [{ id: REMIND_ID }] }).catch(() => {});
        await LocalNotifications.schedule({
          notifications: [{
            id: REMIND_ID, title, body, extra: { planId },
            channelId: 'trip-remind',
            schedule: { at },
          }],
        });
        return true;
      } catch { return false; }
    },
    async cancelRemind() {
      try { await LocalNotifications.cancel({ notifications: [{ id: REMIND_ID }] }); } catch { /* 同上 */ }
    },
  };
}

/* 高德的「当前位置」最终调的是浏览器的 navigator.geolocation，那条链要穿过
   WebView 的权限回调 + 系统权限，中间任何一环哑掉，页面只看到一句「权限未开启」。
   这里把它换成插件的原生定位：权限由我们显式申请，坐标直接来自系统。

   注意返回的仍是 WGS84 原始坐标 —— 高德那侧 convert:true 会照标准做纠偏，
   自己先转一遍反而会偏两次。 */
async function wireGeolocation() {
  let Geolocation;
  try {
    ({ Geolocation } = await import('@capacitor/geolocation'));
  } catch {
    return;
  }
  const toPosition = (position) => ({
    coords: {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      accuracy: position.coords.accuracy,
      altitude: position.coords.altitude ?? null,
      altitudeAccuracy: null,
      heading: position.coords.heading ?? null,
      speed: position.coords.speed ?? null,
    },
    timestamp: position.timestamp || Date.now(),
  });
  const toError = (error) => {
    const code = /NOT_AUTHORIZED|denied|permission|权限未开启/i.test(String(error?.message || error))
      ? 1
      : /timeout/i.test(String(error?.message || ''))
        ? 3
        : 2;
    return { code, message: String(error?.message || '无法获取当前位置'), PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 };
  };
  const optionsOf = (options = {}) => ({
    enableHighAccuracy: options.enableHighAccuracy !== false,
    timeout: options.timeout || 15000,
    maximumAge: options.maximumAge ?? 0,
  });

  const watches = new Map();
  let nextWatch = 1;
  const clearNativeWatch = id => Geolocation.clearWatch({ id }).catch(() => {});

  const patched = {
    async getCurrentPosition(success, failure, options) {
      try {
        /* 第一次用才会弹系统权限：不在启动时就问，免得一进 app 先弹一个不知道干嘛的框。 */
        const current = await Geolocation.checkPermissions();
        if (current.location !== 'granted') {
          const asked = await Geolocation.requestPermissions();
          if (asked.location !== 'granted') {
            failure?.(toError({ message: '定位权限未开启' }));
            return;
          }
        }
        success?.(toPosition(await Geolocation.getCurrentPosition(optionsOf(options))));
      } catch (error) {
        failure?.(toError(error));
      }
    },
    watchPosition(success, failure, options) {
      const handle = nextWatch++;
      const watch = { nativeId: null };
      watches.set(handle, watch);
      void (async () => {
        try {
          const current = await Geolocation.checkPermissions();
          if (!watches.has(handle)) return;
          if (current.location !== 'granted') {
            const asked = await Geolocation.requestPermissions();
            if (!watches.has(handle)) return;
            if (asked.location !== 'granted') throw new Error('定位权限未开启');
          }
          const id = await Geolocation.watchPosition(optionsOf(options), (position, error) => {
            if (!watches.has(handle)) return;
            if (error) failure?.(toError(error));
            else if (position) success?.(toPosition(position));
          });
          if (watches.has(handle)) watch.nativeId = id;
          else await clearNativeWatch(id);
        } catch (error) {
          if (watches.delete(handle)) failure?.(toError(error));
        }
      })();
      return handle;
    },
    clearWatch(handle) {
      const watch = watches.get(handle);
      watches.delete(handle);
      if (watch?.nativeId != null) void clearNativeWatch(watch.nativeId);
    },
  };

  try {
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: patched });
  } catch {
    /* 只读实现就用不上了，留给 WebView 原生那条路 */
  }
}

/* Android 的边缘滑动是系统级「返回」，不接管的话会直接结束应用 —— 页面收不到，人已经在桌面上了。
   接管之后按页面自己的层级走：先关最上面的弹层，再退一级，留在最外层时才退出。
   二级页面靠点 #page-back 完成，不另写一套：那上面的逻辑包括保存草稿、清掉素材库选的日子，
   重写一遍迟早会和界面里那条路走岔。 */
async function wireBackGesture() {
  let App;
  try {
    ({ App } = await import('@capacitor/app'));
  } catch {
    return;
  }
  let lastBack = 0;
  await App.addListener('backButton', async () => {
    if (!document.dispatchEvent(new Event('app:overlay-back', { cancelable: true }))) return;
    const back = document.getElementById('page-back');
    if (back && !back.hidden) {
      back.click();
      return;
    }
    /* 已经在最外层：连滑两次才退，单次滑动更像误触。 */
    const now = Date.now();
    if (now - lastBack < 2000) {
      if (pendingStorage) {
        document.getElementById('native-storage-retry')?.click();
        lastBack = 0;
        return;
      }
      await App.exitApp();
      return;
    }
    lastBack = now;
    try {
      const { toast } = await import('./wishes.js');
      toast('再滑一次退出');
    } catch { /* 提示失败不影响返回本身 */ }
  });
}

async function dispatch(handle, url, input, init) {
  const request = input instanceof Request ? input : null;
  const method = String(init?.method || request?.method || 'GET').toUpperCase();
  const headers = {};
  const source = init?.headers || request?.headers;
  if (source instanceof Headers) source.forEach((value, key) => { headers[key.toLowerCase()] = value; });
  else if (Array.isArray(source)) for (const [key, value] of source) headers[String(key).toLowerCase()] = value;
  else if (source) for (const [key, value] of Object.entries(source)) headers[key.toLowerCase()] = value;

  let body = init?.body ?? null;
  if (body == null && request && method !== 'GET' && method !== 'HEAD') body = await request.arrayBuffer();
  const contentType = String(headers['content-type'] || '');
  const isJson = contentType.startsWith('application/json');

  let payload;
  if (body == null) payload = new Uint8Array();
  else if (typeof body === 'string') payload = new TextEncoder().encode(body);
  else if (body instanceof Blob) payload = new Uint8Array(await body.arrayBuffer());
  else if (body instanceof FormData) {
    /* 现有接口没有一处用 multipart：上传走的是裸 body + x-file-name 头。 */
    throw new Error('这个版本还不支持表单上传');
  } else if (body instanceof ArrayBuffer) payload = new Uint8Array(body);
  else payload = new Uint8Array(body.buffer ? body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) : body);

  headers.host ||= location.host;
  /* 浏览器同源请求不带 Origin 的情况居多；带上会让 local-security 认成跨站。 */
  delete headers.origin;

  const req = {
    method,
    url: url.pathname + url.search,
    headers,
    async *[Symbol.asyncIterator]() {
      if (!payload.length) return;
      /* readJson 按字符串拼，readBytes 按字节拼 —— 两种读法各给对的那一种。 */
      if (isJson) yield new TextDecoder().decode(payload);
      else yield payload;
    },
  };

  let status = 200;
  const outHeaders = {};
  const chunks = [];
  let finish;
  const finished = new Promise((resolve) => { finish = resolve; });
  const res = {
    headersSent: false,
    writeHead(code, values) { status = code; for (const [key, value] of Object.entries(values || {})) outHeaders[key] = String(value); },
    setHeader(key, value) { outHeaders[key] = String(value); },
    getHeader(key) { return outHeaders[key]; },
    write(chunk) { if (chunk != null) chunks.push(toBytes(chunk)); return true; },
    end(chunk) { if (chunk != null) chunks.push(toBytes(chunk)); finish(); },
    on() {}, once() {}, emit() {},
  };

  void handle(req, res);
  await finished;

  /* 204/304 不许带 body，构造 Response 时会被拒。 */
  const noBody = status === 204 || status === 304;
  return new Response(noBody ? null : concat(chunks), { status, headers: outHeaders });
}

function toBytes(chunk) {
  if (chunk instanceof Uint8Array) return chunk;
  if (chunk instanceof ArrayBuffer) return new Uint8Array(chunk);
  if (ArrayBuffer.isView(chunk)) return new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength);
  return new TextEncoder().encode(String(chunk));
}

function concat(chunks) {
  if (chunks.length === 1) return chunks[0];
  const size = chunks.reduce((sum, item) => sum + item.length, 0);
  const out = new Uint8Array(size);
  let at = 0;
  for (const item of chunks) { out.set(item, at); at += item.length; }
  return out;
}
