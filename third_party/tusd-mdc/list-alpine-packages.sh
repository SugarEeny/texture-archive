#!/bin/sh
# mdc 独自: イメージに入っている Alpine のパッケージの、版・ライセンス・ソースの場所を一覧にする。
# 本体の Dockerfile も使う（tusd のビルドはこのフォルダの外を読めないので、ここに置く）。
set -eu

echo "Alpine Linux packages in this image (unmodified)"
echo "Build recipe: main/<origin> or community/<origin> under the URL (APKBUILD has the upstream source URL)."
echo "Source archives: https://distfiles.alpinelinux.org/distfiles/"
echo
awk -F: '
  /^P:/ { name = $2 }
  /^V:/ { version = $2 }
  /^L:/ { license = $2 }
  /^o:/ { origin = $2 }
  /^c:/ { commit = $2 }
  /^$/ {
    if (name != "") {
      print name " " version " | " license " | origin: " origin \
        " | https://gitlab.alpinelinux.org/alpine/aports/-/tree/" commit
    }
    name = version = license = origin = commit = ""
  }
' /lib/apk/db/installed
