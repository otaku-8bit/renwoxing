#!/usr/bin/env python3
"""只做一件事：把一篇小红书笔记的正文读回来，不需要账号 Cookie。

为什么得用 Python：
    小红书认的是 TLS 指纹，不是 UA、也不是 http 版本。
    同一个 URL、同一 token、同一秒 ——
        curl 8.7.1（libcurl/SecureTransport）→ 307 跳 /login
        Node 原生 fetch（undici）          → 307 跳 /login
        curl_cffi impersonate=chrome       → 200，页面里带 noteDetailMap
    所以这件事在 Node 里绕不过去，只能借 curl_cffi 的握手。

两道门（都不在 Cookie 上）：
    1. 链接必须带 `xsec_token`。裸 /explore/{id} 一律跳 /404；
       而且 token 是按篇发的 —— 拿 A 篇的 token 配 B 篇的编号，同样 /404。
    2. token 得是网页那种（`AB…` 开头）。App 接口（TikHub 搜索）给的是 `YB…`，
       拿去拼网页链接必跳 /login。

第三条是踩过的坑，写下来免得后人再翻一遍：
    **UA 里的 Chrome 版本必须和 TLS 指纹那档对齐。**
    一开始只认 `chrome146` 能读，152 / 150 / 131 / 110 全跳 /login，看着像「只认某一个版本」。
    其实 UA 一直写死成 146：指纹是 chrome150、UA 说自己是 146，两头对不上，就被拦了。
    把 UA 跟着指纹一起换（chrome150 + Chrome/150）——全通。
    所以别写死任何版本号，也别写死 UA，两个一起从指纹名里取。

用法：echo '{"url":"https://..."}' | python3 xhs-reader.py
     stdout 只有一行 JSON：{"ok":true,"note":{...}} 或 {"ok":false,"code":"...","reason":"..."}
     诊断信息一律走 stderr —— stdout 是给 Node 解析的，掺一行日志就废了。
"""
import json
import re
import sys

# 卡在门上时给 Node 的代号。界面靠这个决定「要不要问用户走付费通道」。
NEED_TOKEN = 'no-token'
EXPIRED = 'expired'
LOGIN = 'login'
EMPTY = 'empty'
NETWORK = 'network'

STATE = re.compile(r'window\.__INITIAL_STATE__\s*=\s*(\{.*?\})\s*</script>', re.S)
# 三种写法都要认：App 分享短链展开后落在 `/discovery/item/{id}`（不是 `/explore/`）。
# 只认 `/explore/` 的代价：编号抠不出来，回给界面的原文链接就成了
# `https://www.xiaohongshu.com/explore/`（尾巴空着），存下来点「回原文」必然 404。
NOTE_ID = re.compile(r'/(?:explore|discovery/item|note)/([a-f0-9]{24})', re.I)


def bail(code, reason):
    print(json.dumps({'ok': False, 'code': code, 'reason': reason}, ensure_ascii=False))
    sys.exit(0)


def headers(chrome_version):
    """UA 与指纹同版本 —— 这是这条通道唯一真正的开关，见文件顶上第三条。"""
    return {
        'user-agent': ('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) '
                       'AppleWebKit/537.36 (KHTML, like Gecko) '
                       'Chrome/%s.0.0.0 Safari/537.36' % chrome_version),
        'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'accept-language': 'zh-CN,zh;q=0.9,en;q=0.6',
    }


def fingerprints(cached=None):
    """装上了哪几档指纹就用哪几档，越新越靠前。

    curl_cffi 每升级一版会多出几档新的 Chrome；写死 `chrome146` 的话，
    哪天这一版被认出来就整条通道躺下。现挑最新的，不行再退一档。

    实测最新的两档（chrome152 / chrome151）会落到 `website-login/captcha`，
    chrome150 才通 —— 所以「先试最新的」每次都要白敲两次门。
    `cached` 是上次成功的那一档，有它就从它开始，正常一次读完。"""
    names = []
    try:
        from curl_cffi.requests.impersonate import BrowserTypeLiteral
        from typing import get_args
        names = [n for n in get_args(BrowserTypeLiteral) if re.fullmatch(r'chrome\d+', str(n))]
    except Exception as error:  # noqa: BLE001
        print('[xhs] no fingerprint list: %s' % error, file=sys.stderr)
    names.sort(key=lambda n: int(n[6:]), reverse=True)
    if cached and cached in names:
        names.remove(cached)
        names.insert(0, cached)
    return names[:4] or []


def fetch(url, timeout, cached=None, state=None):
    """试到读出来为止。有缓存指纹时正常一次就成，多出来的那几次只在真被拦时发生。"""
    from curl_cffi import requests as requests_cffi
    last = (None, None, NETWORK)
    for name in fingerprints(cached):
        version = name[6:]
        try:
            session = requests_cffi.Session(impersonate=name)
            response = session.get(url, headers=headers(version), timeout=timeout,
                                   verify=False, allow_redirects=True)
        except Exception as error:  # noqa: BLE001 —— 什么都可能是网络
            print('[xhs] %s request failed: %s' % (name, error), file=sys.stderr)
            last = (None, None, NETWORK)
            continue
        final = str(response.url)
        print('[xhs] %s %s %s len=%d' % (name, response.status_code, final[:60], len(response.text)),
              file=sys.stderr)
        if '/login' in final or '/website-login' in final or 'captcha' in final:
            # 指纹这一档被认出来了（或 token 过期）。换下一档再敲一次。
            last = (None, final, LOGIN)
            continue
        if '/404' in final:
            # 换指纹救不了：404 说的是这条链接（或这个 token）指不到东西
            return response, final, EXPIRED
        if 'noteDetailMap' not in response.text and 'window.__INITIAL_STATE__' not in response.text:
            last = (None, final, EMPTY)
            continue
        if state and name != cached:
            try:
                with open(state, 'w') as fh:
                    fh.write(name)
            except OSError:
                pass
        return response, final, None
    return last


def pick_note(state):
    """一篇页面里通常只有一条 noteDetailMap，但「相关推荐」有时会带出别的。
    取正文最长的那条 —— 主笔记一定比推荐位那条长。"""
    best = None
    notes = ((state.get('note') or {}).get('noteDetailMap') or {})
    if not isinstance(notes, dict):
        return None
    for value in notes.values():
        note = (value or {}).get('note') or {}
        if not isinstance(note, dict):
            continue
        desc = note.get('desc') or ''
        if best is None or len(desc) > len(best.get('desc') or ''):
            best = note
    return best


def note_from_raw(html):
    """状态块里混着 undefined 之外的怪写法、json 解不动时退到抠字段。
    只保证标题和正文 —— 少几个字段也比整篇读不到强。"""
    descs = re.findall(r'"desc"\s*:\s*"((?:[^"\\]|\\.)*)"', html)
    if not descs:
        return None
    longest = max(descs, key=len)
    try:
        content = json.loads('"' + longest + '"')
    except Exception:  # noqa: BLE001
        content = longest
    if len(content.strip()) < 10:
        return None
    titles = re.findall(r'"title"\s*:\s*"((?:[^"\\]|\\.)*)"', html)
    title = ''
    if titles:
        try:
            title = json.loads('"' + max(titles, key=len) + '"')
        except Exception:  # noqa: BLE001
            title = ''
    return {'title': title, 'desc': content, 'time': None, 'user': {}}


def shape(note, note_id):
    content = str(note.get('desc') or '').strip()
    if not content:
        return None
    stamp = note.get('time') or note.get('lastUpdateTime')
    published = None
    try:
        ms = int(stamp)
        if ms < 10 ** 12:  # 秒和毫秒靠量级分，别猜字段名
            ms *= 1000
        if ms > 1262304000000:  # 2010 年以前不可能是笔记时间
            from datetime import datetime, timezone
            published = (datetime.fromtimestamp(ms / 1000, tz=timezone.utc)
                         .isoformat().replace('+00:00', 'Z'))
    except (TypeError, ValueError):
        pass
    author = ((note.get('user') or {}).get('nickname')
              or (note.get('user') or {}).get('nickName') or '')
    return {
        'platform': 'xiaohongshu',
        'id': str(note.get('noteId') or note.get('id') or note_id or ''),
        'title': str(note.get('title') or '')[:200],
        'content': content[:12000],
        'url': 'https://www.xiaohongshu.com/explore/' + (note_id or ''),
        'author': str(author)[:100],
        'publishedAt': published,
    }


def main():
    payload = json.loads(sys.stdin.read() or '{}')
    url = str(payload.get('url') or '').strip()
    timeout = float(payload.get('timeout') or 20)
    if not url:
        bail(NETWORK, '没有要读的链接')
    # 门 1：没有 token 就别发请求了，裸链接必定跳 404
    if 'xsec_token=' not in url:
        bail(NEED_TOKEN, '这条链接没带访问令牌')
    match = NOTE_ID.search(url)
    note_id = match.group(1) if match else ''

    try:
        from curl_cffi import requests as _probe  # noqa: F401
    except ImportError:
        bail('unavailable', '免费通道的依赖没装上')

    response, final, failure = fetch(url, timeout, cached=payload.get('cached'),
                                     state=payload.get('state'))
    if failure == EXPIRED:
        bail(EXPIRED, '这条链接指不到那一篇')
    if failure == LOGIN:
        # 带 AB token 也会掉进来的时候，多半是 token 过期了
        bail(LOGIN, '被要求登录')
    if not response:
        bail(NETWORK, '请求没发出去')

    html = response.text
    print('[xhs] final %s len=%d' % (final[:70], len(html)), file=sys.stderr)

    note = None
    found = STATE.search(html)
    if found:
        try:
            note = pick_note(json.loads(found.group(1).replace('undefined', 'null')))
        except Exception as error:  # noqa: BLE001
            print('[xhs] state parse failed: %s' % error, file=sys.stderr)
    if not note:
        note = note_from_raw(html)

    shaped = shape(note, note_id) if note else None
    if not shaped:
        bail(EMPTY, '页面里没有正文')

    print(json.dumps({'ok': True, 'note': shaped}, ensure_ascii=False))


if __name__ == '__main__':
    main()
