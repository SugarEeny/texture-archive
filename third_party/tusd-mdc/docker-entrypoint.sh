#!/bin/sh
# mdc 独自: texture-archive と組んで動かすときの tusd の起動（上流の tusd には無いファイル）。
#
# 以前は docker-compose.yml の command にシェルで書いていたが、TrueNAS の画面に貼る YAML では
# `$$` やシェルの組み立てがどう扱われるか分からないので、イメージ側へ移した。
#
# - フックの共有シークレットは TUSD_HOOK_SECRET があればそれ、無ければ texture-archive が初回起動で作る
#   /app/data/.tusd-hook-secret を待って読む（server/helpers/tusdHookSecret.ts）
# - 通知先は TUSD_HOOK_BASE（既定 http://texture-archive:7842 = compose のサービス名と本体のポート）
# - -max-size は 1 ファイルの最後の歯止め（1 TiB = 設定で選べる上限の最大値）。実際の上限は作成時に
#   本体がアプリの設定（uploads.maxFileBytes、既定 50 GiB）で確かめる
# - 引数を渡すと末尾に足す
set -eu

secret=$(printf '%s' "${TUSD_HOOK_SECRET:-}" | tr -d '[:space:]')
if [ -z "$secret" ]; then
  while [ ! -s /app/data/.tusd-hook-secret ]; do
    echo 'waiting for /app/data/.tusd-hook-secret'
    sleep 1
  done
  secret=$(tr -d '[:space:]' < /app/data/.tusd-hook-secret)
fi

exec tusd \
  -host=0.0.0.0 \
  -port=1080 \
  -base-path=/api/upload/ \
  -upload-dir=/app/data/.tusd_uploads \
  -behind-proxy \
  -disable-download \
  -max-size=1099511627776 \
  "-hooks-http=${TUSD_HOOK_BASE:-http://texture-archive:7842}/internal/tusd-hooks/$secret" \
  -hooks-enabled-events=pre-finish,post-finish \
  "$@"
