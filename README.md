# TextureArchive

自分で買った・支援して手に入れたデジタル作品を、1 か所にまとめて見るためのメディアサーバーです。
漫画・CG 集・音声作品・動画・音楽・小説を、自分のサーバーに置いてブラウザから楽しめます。

> **In English:** TextureArchive is a self-hosted media server for digital works you own — manga, illustrations, voice works,
> videos, music and novels — with purchase records, tagging and built-in viewers. The UI and the documentation are in Japanese only.
> It is meant to run inside your LAN or VPN; do not expose it to the internet. Licensed under AGPL-3.0-only (logo and name excluded).

画面の作品は、すべて動作確認用に作った架空のものです。

![すべての作品](docs/images/contents.webp)

## できること

| 機能 | 内容 |
|---|---|
| **対応形式** | 漫画・CG 集・画像・動画・音声・小説・記事を、1 つの棚に並べられます |
| **ビューアー** | 見開き・縦書き・画質の切り替え・区間リピート・ブックマーク・続きから再生 |
| **入手の記録** | 買い切り・定額支援・SNS ごとに、購入日・価格・プランなどを残せます |
| **整理と検索** | シリーズ・タグ・マイリスト・プレイリスト・絞り込みの保存・ダッシュボード |
| **スマホ対応** | 画面の幅に合わせて表示が変わります。ホーム画面にも置けます |
| **家族で共有** | 進捗とリストはユーザーごとに分かれます。レーティングで見られる作品を制限できます |
| **外部連携** | API キーを使って、外から作品の情報やファイルを送り込めます |

| ダッシュボード | 作品の詳細 |
|---|---|
| ![ダッシュボード](docs/images/dashboard.webp) | ![作品の詳細](docs/images/detail.webp) |

| オーディオ | 外部から送った情報の取り込み |
|---|---|
| ![オーディオのビューアー](docs/images/audio.webp) | ![取り込み](docs/images/inbox.webp) |

| スマートフォン |
|---|
| <img src="docs/images/mobile.webp" alt="スマートフォンの表示" width="240"> |

## 対応しているファイル

| 作品形式 | 拡張子 |
|---|---|
| 漫画・CG 集 | `cbz` `zip` `pdf` `jpg` `jpeg` `png` `gif` `webp` |
| 画像 | `jpg` `jpeg` `png` `gif` `bmp` `webp` `avif` `svg` `psd` `clip` `pdf` |
| 動画 | `mp4` `mkv` `webm` `mov` `m4v` `avi` `wmv` `flv` |
| 音声作品・オーディオ | `mp3` `flac` `wav` `m4a` `aac` `ogg` `opus` `wma` |
| 小説 | `epub` `txt` `zip` |
| その他ファイル | `rar` `7z` `cbr` `cb7` など。保管とダウンロードだけで、中身は開けません |

- 記事は、ファイルを入れるのではなく画面の中で Markdown で書きます
- 小説の `txt` は、青空文庫形式のルビと見出しに対応しています

## 使う前に

- **インターネットへ直接公開しないでください。** 家の中の LAN か、Tailscale などの VPN の中で使う前提で作っています
- 画面と文書は日本語だけです
- 作品は付いていません。作品を集める機能もありません。自分が持っているファイルを入れて使います
- 大切な作品は、必ず別の場所にも控えを取ってください（[バックアップと復元](docs/backup.md)）

## 入れる

Docker の入った 64 ビットの Linux（x86_64 / arm64）で動きます。

| | 最低 | 推奨 |
|---|---|---|
| CPU / メモリ | 2 コア / 2 GB | 4 コア / 4 GB |
| ディスク | 5 GB と、作品の分 | データの置き場所は SSD |
| ブラウザ | Chrome / Edge 111、Safari（iOS）16.4、Firefox 128 | それぞれの最新版 |

数字は見積もりです。根拠と、確かめてある組み合わせは[動作環境](docs/install.md#動作環境)にあります。

```bash
mkdir texture-archive && cd texture-archive
mkdir data
curl -fsSLO https://raw.githubusercontent.com/SugarEeny/texture-archive/main/deploy/docker/compose.yaml
printf 'TA_UID=%s\nTA_GID=%s\n' "$(id -u)" "$(id -g)" > .env
docker compose up -d
```

`http://<サーバーの IP>:7842` を開いて管理者を作ります。必要なトークンの見方や、HTTPS、GPU の設定は
[導入の手順](docs/install.md)にあります。

## 文書

| 文書 | 内容 |
|---|---|
| [導入の手順](docs/install.md) | Docker で入れる・更新する・困ったとき |
| [TrueNAS へ出す手順](docs/deploy-truenas.md) | TrueNAS のアプリとして入れる |
| [使い方](docs/guide.md) | 作品の追加、ビューアー、ユーザーと R18 の制限 |
| [バックアップと復元](docs/backup.md) | 控えの取り方と戻し方 |
| [認証の運用](docs/auth-operations.md) | パスワードのリセット、Cookie、API キー |
| [外部のツールから送る](docs/integration.md) | 自作の拡張やスクリプトから情報を送り込む |

## サポートについて

個人が自分のために作っているものを、そのまま公開しています。

- 不具合の報告は Issue で受け付けますが、**返信や修正は約束できません**
- 機能の要望は [Discussions の Ideas](https://github.com/SugarEeny/texture-archive/discussions/categories/ideas) に書いてください。賛成の多さは参考にしますが、
  **返信や実装は約束できません**
- プルリクエストは受け付けていません。改造したいときは、ライセンスの範囲で自由にフォークしてください
- 弱点（脆弱性）を見つけたときは、Issue ではなく [SECURITY.md](SECURITY.md) の方法で知らせてください

## 開発について

React・Express・Prisma（SQLite）で作っています。ソースからのビルドは
[導入の手順](docs/install.md#ソースからビルドする)を見てください。

- 開発は非公開のリポジトリで行い、リリースごとに中身をここへ書き出しています
- コードの中に出てくる `docs/lessons.md`・`docs/design_system.md`・`docs/inbox-extension.md` などは、公開していない開発用の文書です
- 開発には AI（Claude Code）を使っています

## ライセンス

[AGPL-3.0-only](LICENSE)。改変したものをネットワーク越しに他の人へ使わせるときも、ソースの公開が要ります。

**ロゴと名前はライセンスの対象外です**（[TRADEMARKS.md](TRADEMARKS.md)）。同梱している第三者のものは
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) にまとめています。
