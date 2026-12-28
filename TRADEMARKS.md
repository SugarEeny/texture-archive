# ロゴと名前の扱い

TextureArchive のソースコードは [GNU Affero General Public License v3.0](LICENSE)（AGPL-3.0-only）で公開しています。
**ロゴと名前は、このライセンスの対象に含まれません。**

Copyright (C) 2026 Eeny. ロゴの権利はすべて留保します。

## 対象

- **ロゴ**: 次のファイルと、そこに描かれた図柄
  - `public/icons/` のすべて
  - `public/favicon.ico`
  - `public/apple-touch-icon.png`
  - `src/components/common/BrandSpinner.tsx` が描く図柄（読み込み中の表示）
  - `src/components/contents/EmptyShelfArt.tsx` が描く図柄（作品が無いときの表示）
- **名前**: 「TextureArchive」「texture-archive」

## 許可なくできること

- 改変していない TextureArchive を、ロゴを含んだまま使う・複製する・再配布する
- 記事・動画・一覧サイトなどで、TextureArchive を紹介するためにロゴと名前を使う
- 「TextureArchive をもとにしている」「TextureArchive と連携する」のように、事実を説明するために名前を使う
- 自分だけで使うために改変したものを、ロゴを替えずに使う

## できないこと

- 改変したものや派生したアプリを、このロゴを付けて公開・配布する
- 公式のもの、または作者が承認したものと誤解される形で、ロゴや名前を使う
- ロゴを改変して、別のアプリやサービスの目印に使う

## 改変したものを公開するとき

上の対象ファイルを自分のものに差し替え、別の名前を付けてください。画面に出る名前は `index.html` と
`public/manifest.json`、`src/` の中の「TextureArchive」です。もとにしたことの説明と、AGPL-3.0 が求める
著作権表示とソースコードの提供は、差し替えたあとも必要です。画面（設定 → このアプリについて）に出るソースコードの URL は、
`src/utils/appInfo.ts` で自分のものに変えてください。

この文書は、AGPL-3.0 の第 7 条 (e) に基づき、商標としての権利を許諾しないことも示します。

---

**In English (summary):** The source code is licensed under AGPL-3.0-only. The logo (files listed above) and the
name "TextureArchive" are **not** covered by that license; all rights in the logo are reserved. You may
redistribute unmodified copies with the logo and use it to refer to this project. If you publish a modified
version, replace the logo and use a different name.
