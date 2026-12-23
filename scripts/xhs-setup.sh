#!/bin/sh
# 装小红书免费通道要用的那个 venv。
#
# 为什么得单独一个 Python：小红书认 TLS 指纹，Node（undici）和系统 curl 都被 307 到 /login，
# 只有 curl_cffi 那种「真浏览器握手」读得出来。详见 scripts/xhs-reader.py 顶上那段。
#
# 装在数据目录旁边（xhs-venv），因为 server.js 就是这么找的：
#   path.resolve(DATE_AGENT_DATA_DIR, '..', 'xhs-venv', 'bin', 'python3')
# 想装到别处就设 XHS_PYTHON 指向那个解释器。
#
# 用法：sh scripts/xhs-setup.sh
set -e

ROOT=$(cd "$(dirname "$0")/.." && pwd)
DATA_DIR=${DATE_AGENT_DATA_DIR:-"$ROOT/../data"}
VENV=$(cd "$(dirname "$DATA_DIR")" && pwd)/xhs-venv
PY=${XHS_BASE_PYTHON:-python3}

echo "venv → $VENV"
[ -x "$VENV/bin/python3" ] || "$PY" -m venv "$VENV"
"$VENV/bin/python" -m pip install --quiet --upgrade pip
"$VENV/bin/python" -m pip install --quiet curl_cffi
"$VENV/bin/python" - <<'EOF'
import curl_cffi
print('curl_cffi', curl_cffi.__version__, 'ok')
EOF
echo "装好了。改过这一层要重启服务（lib/ 变了）：launchctl kickstart -k gui/$(id -u)/com.renwoxing.dateagent"
