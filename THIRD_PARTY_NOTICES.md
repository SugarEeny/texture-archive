# 第三者のソフトウェアと素材

TextureArchive は次のソフトウェアと素材を含むか、利用しています。それぞれのライセンスは TextureArchive の
ライセンス（AGPL-3.0-only）とは別に適用されます。

## このリポジトリに含まれるもの

| 名前 | 場所 | ライセンス |
|---|---|---|
| [tusd](https://github.com/tus/tusd) v2.10.4（改変あり。変更点は同じ場所の `README.md`） | `third_party/tusd-mdc/` | MIT（`third_party/tusd-mdc/LICENSE.txt`） |
| [Manrope](https://github.com/sharanda/manrope) | `public/fonts/Manrope-variable.woff2` | SIL Open Font License 1.1（`public/fonts/OFL.txt`） |
| [shadcn/ui](https://github.com/shadcn-ui/ui) | `src/components/ui/` | MIT（下に全文） |
| [psd-zoo](https://github.com/signal-slot/psd-zoo)（テスト用の画像） | `server/test/fixtures/psd-zoo/` | CC0 1.0（同じ場所の `LICENSE`） |

## npm のパッケージ

ライセンスの一覧と全文は、アプリの**設定 → このアプリについて → 使っているソフトウェア**で読めます（ビルドのときに
`node_modules` から自動で作ります）。ソースからは、`npm ci` のあと `node_modules/<パッケージ名>/` で読めます。多くは MIT / ISC / BSD / Apache-2.0 です。それ以外の主なもの:

| 名前 | ライセンス | 使い方 |
|---|---|---|
| `ffmpeg-static` | GPL-3.0-or-later | ffmpeg の実行ファイル。別のプログラムとして起動する。手元で動かすとき用で、Docker のイメージには入れない |
| `@ffprobe-installer/*` | GPL-3.0 または LGPL-2.1（環境による） | ffprobe の実行ファイル。同上 |
| `@img/sharp-libvips-*` | LGPL-3.0-or-later | `sharp` が使う画像処理のライブラリ |
| `lightningcss` | MPL-2.0 | ビルド時の CSS の処理 |
| `elkjs` | EPL-2.0 | `prisma` に付いてくる開発用の画面が使う。TextureArchive のコードからは使わない |

## Docker のイメージに入るもの

`Dockerfile` は [Node.js](https://github.com/nodejs/node) のイメージに [Alpine Linux](https://www.alpinelinux.org/) のパッケージを
足したものです。どれも別のプログラムとして起動するか、その部品として読み込まれるもので、改変していません。

| 名前 | 主なライセンス |
|---|---|
| Node.js | MIT（組み込まれた部品の分も含む全文は `scripts/licenses/texts/nodejs.txt`） |
| ffmpeg | GPL-3.0-or-later（`--enable-gpl --enable-version3` で作られているため） |
| poppler-utils | GPL-2.0-or-later |
| chromaprint | MIT |
| Mesa（VAAPI ドライバ） | MIT AND SGI-B-2.0 AND BSL-1.0 |
| intel-media-driver（x86_64 のみ） | BSD-3-Clause AND MIT |
| libva-intel-driver（x86_64 のみ） | MIT |

イメージの `/usr/share/licenses/` に、次のものを入れています。

- `alpine-packages.txt`: 入っている Alpine のパッケージすべての**版・ライセンス・ソースの場所**。ソースの場所は、その版を作った
  [aports](https://gitlab.alpinelinux.org/alpine/aports) のコミットで、中の `APKBUILD` に元のソースの取得元があります。取得元の控えは
  [distfiles](https://distfiles.alpinelinux.org/distfiles/) にあります
- GPL / LGPL の全文と、TextureArchive のライセンス
- tusd のイメージでは、tusd に組み込まれた Go の部品すべてのライセンス文と、その版のソースの場所（`tusd/SOURCES.txt`）

たとえば次のように読めます。

```bash
docker run --rm --entrypoint cat ghcr.io/sugareeny/texture-archive:latest /usr/share/licenses/alpine-packages.txt
```

---

## shadcn/ui

MIT License

Copyright (c) 2023 shadcn

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
