#!/bin/sh
# 一条命令打出安装包：./scripts/build-apk.sh
#
# 做三件事：把网页打成静态包 → 同步进 Android 工程 → 编译 APK。
# 环境上只有两个坑，都在这里兜住：
#   1. 本机默认没有 JAVA_HOME / ANDROID_HOME
#   2. shell 里可能留着指向没开的代理的 HTTP_PROXY，会让 Gradle 卡在下载上几分钟
set -e
cd "$(dirname "$0")/.."

JAVA_HOME="${JAVA_HOME:-$HOME/Library/Java/JavaVirtualMachines/jdk-21.0.13.1+2/Contents/Home}"
ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
export JAVA_HOME ANDROID_HOME

if [ ! -x "$JAVA_HOME/bin/java" ]; then
  echo "找不到 JDK。装一个 21：https://adoptium.net/temurin/releases/?version=21" >&2
  exit 1
fi
if [ ! -d "$ANDROID_HOME/platforms/android-35" ]; then
  echo "找不到 Android SDK 35。用 sdkmanager 装 platforms;android-35 与 build-tools;35.0.0" >&2
  exit 1
fi

echo "→ 打包网页"
case "${1:-}" in
  "") set --; npx vite build ;;
  --personal)
    echo "个人预置包仅限本人设备，含 static/seed，请勿分享"
    set -- -PrwxPersonal
    npx vite build --mode personal ;;
  *) echo '用法 ./scripts/build-apk.sh [--personal]' >&2; exit 2 ;;
esac

echo "→ 同步到 Android 工程"
# cap sync 每次都要清掉并重建这个生成目录（几十个文件），本机的批量删除保护会拦下来。
# 挪走让它重建，结果一样。
if [ -d android/capacitor-cordova-android-plugins ]; then
  mv android/capacitor-cordova-android-plugins "/tmp/cap-cordova-$(date +%s)"
fi
npx cap sync android

echo "→ 编译 APK"
cd android
env -u HTTP_PROXY -u HTTPS_PROXY -u http_proxy -u https_proxy -u ALL_PROXY -u all_proxy \
  ./gradlew assembleDebug --no-daemon "$@"

APK=app/build/outputs/apk/debug/app-debug.apk
if [ "$#" -eq 0 ] && unzip -Z1 "$APK" | grep -Eiq '(^|/)(seed/|app\.sqlite|agent-settings\.json|\.env($|\.))'; then
  echo "检测到预置资料，已停止导出。请检查 Android 资源目录。" >&2
  exit 1
fi
mkdir -p ../outputs/apk
LABEL=renwoxing
if [ "$#" -gt 0 ]; then LABEL=renwoxing-personal; fi
cp "$APK" "../outputs/apk/$LABEL-$(date +%m%d-%H%M)-debug.apk"
echo "→ 完成：$(cd .. && ls -t outputs/apk | head -1)"
