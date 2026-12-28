#!/bin/sh
# mdc 独自: tusd の実行ファイルに組み込まれる Go の部品のライセンス文と、ソースの場所を集める。
# イメージで配るときに添えるため（MIT / BSD / Apache-2.0 は著作権表示、MPL-2.0 はソースの場所が要る）。
#   sh collect-licenses.sh <出力先>
# ライセンス文の見つからない部品があれば失敗する（go.mod を更新したときに気づけるように）。
set -eu

out=$1
list=$(mktemp)
trap 'rm -f "$list"' EXIT

# 実際に組み込まれるパッケージだけ（テストや例だけが使う部品は入らない）
CGO_ENABLED=0 GOOS=linux go list -deps \
  -f '{{with .Module}}{{if not .Main}}{{.Path}}|{{.Version}}|{{.Dir}}|{{$.Dir}}{{end}}{{end}}' \
  ./cmd/tusd | sort -u | grep -v '^$' > "$list"
[ -s "$list" ] || { echo "部品の一覧が空です" >&2; exit 1; }

mkdir -p "$out/modules"
cp LICENSE.txt "$out/tusd-LICENSE.txt"
cp "$(go env GOROOT)/LICENSE" "$out/go-LICENSE.txt"

# パッケージの場所からモジュールの根まで上りながら集める（下の階層にだけ置いているモジュールがある）
while IFS='|' read -r module version moddir pkgdir; do
  dir=$pkgdir
  while :; do
    rel=${dir#"$moddir"}
    for f in "$dir"/*; do
      case "$(basename "$f" | tr '[:upper:]' '[:lower:]')" in
        *.go) ;;
        license* | licence* | copying* | notice* | copyright* | patents*)
          if [ -f "$f" ]; then
            mkdir -p "$out/modules/$module@$version$rel"
            cp "$f" "$out/modules/$module@$version$rel/"
          fi
          ;;
      esac
    done
    [ "$dir" = "$moddir" ] && break
    dir=$(dirname "$dir")
  done
done < "$list"

missing=0
{
  echo "tusd に組み込まれている Go の部品と、その版のソースコードの場所"
  echo
  cut -d'|' -f1,2 "$list" | sort -u | while IFS='|' read -r module version; do
    # Go の配布サーバーは、大文字を「! + 小文字」で表す
    escaped=$(printf '%s' "$module" | awk '{
      s = ""
      for (i = 1; i <= length($0); i++) {
        c = substr($0, i, 1)
        s = s (c ~ /[A-Z]/ ? "!" tolower(c) : c)
      }
      print s
    }')
    echo "$module $version  https://proxy.golang.org/$escaped/@v/$version.zip"
  done
} > "$out/SOURCES.txt"

for entry in $(cut -d'|' -f1,2 "$list" | sort -u | tr '|' '@'); do
  if [ ! -d "$out/modules/$entry" ]; then
    echo "ライセンス文が見つかりません: $entry" >&2
    missing=1
  fi
done
chmod -R u=rwX,go=rX "$out"
exit "$missing"
