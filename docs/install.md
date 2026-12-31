# 導入の手順（Docker）

Linux の PC やサーバーに Docker で入れる手順です。TrueNAS では [deploy-truenas.md](deploy-truenas.md) を見てください。

## 必要なもの

- Docker と Docker Compose（`docker compose version` が通ること）
- 64 ビットの Linux。x86_64（amd64）と arm64（Raspberry Pi など）のイメージを配布していて、機械に合う方が自動で選ばれます。
  32 ビットの OS では動きません。**`0.1.0` は amd64 だけ**なので、arm64 ではそれより新しい版を使ってください
- 作品を置くディスクの空き。イメージだけで約 2.5 GB 使います。機械の性能の目安は[動作環境](#動作環境)にあります
- データの置き場所は、その機械に直接つながったディスクにすること。**NFS や SMB のネットワークドライブに置くと
  データベースが壊れます**

> **インターネットへ直接公開しないでください。** 家の中の LAN か、Tailscale などの VPN の中で使う前提で作っています。

## 動作環境

### サーバー

| | 最低 | 推奨 |
|---|---|---|
| OS | 64 ビットの Linux と Docker Compose | 同じ（x86_64） |
| CPU | 2 コア | 4 コア以上 |
| メモリ | 2 GB | 4 GB。大きな PSD をレイヤー表示するなら 8 GB |
| ディスク | 5 GB と、作品の分 | データの置き場所は SSD |
| GPU | 不要 | 画質を下げた動画をよく見るなら AMD か Intel |

コア数とメモリは、次の実測からの見積もりです。この性能の機械で試したものではありません。

- **メモリ**: PSD のレイヤー表示で、最大 約 2.1 GB を使ったことがあります。2 GB の機械では、大きな PSD のレイヤー表示は使えません
- **CPU**: いちばん重いのは、動画の画質を下げて見るときの変換です。1080p を 720p にするのに、Ryzen 5 9600X で 1 本あたり
  0.3〜0.5 コア分を使いました。変換は 2 本まで同時に動きます。元の画質のまま再生できる動画では、変換は要りません
- **ディスク**: 変換した動画は一時的なもので、見終わると自動で消えます

変換が追いつくかは、起動した後に次のコマンドで測れます（1 分ほど）。`倍速` が 1x を下回る機械では、GPU を使うか、
元の画質で見てください。

```bash
docker compose exec texture-archive node dist/server/server/scripts/videoBench.js
```

### 見る側のブラウザ

| ブラウザ | 版 |
|---|---|
| Chrome / Edge | 111 以降 |
| Safari（iPhone / iPad は iOS / iPadOS の版） | 16.4 以降 |
| Firefox | 128 以降 |

使っている部品が対応している範囲です。各ブラウザのいちばん古い版で試したものではありません。

### 確かめてある組み合わせ

| | 確認済み | 未確認 |
|---|---|---|
| サーバー | TrueNAS 25.10（x86_64） | Raspberry Pi などの arm64 の実機（arm64 は Mac の Docker でだけ確認） |
| GPU | AMD（Ryzen 5 9600X の内蔵） | Intel |
| ブラウザ | PC の Chrome、iPhone の Safari | Firefox、Edge、Android |

## 1. 入れる

```bash
mkdir texture-archive && cd texture-archive
mkdir data    # 先に自分で作る。Docker に作らせると root の持ち物になり、書き込めない
curl -fsSLO https://raw.githubusercontent.com/SugarEeny/texture-archive/main/deploy/docker/compose.yaml
```

自分のユーザーの番号を `.env` に書きます。

```bash
printf 'TA_UID=%s\nTA_GID=%s\n' "$(id -u)" "$(id -g)" > .env
```

起動します。

```bash
docker compose up -d
docker compose logs -f texture-archive    # Server started が出れば起動完了。Ctrl+C で抜ける
```

### 変えられる値

`compose.yaml` と同じフォルダの `.env` に書きます。

| 名前 | 既定 | 意味 |
|---|---|---|
| `TA_DATA_DIR` | `./data` | データの置き場所。データベース・作品ファイル・設定がすべて入る |
| `TA_UID` / `TA_GID` | `1000` | 動かすユーザーの番号。データの置き場所の持ち主とそろえる |
| `TA_PORT` | `7842` | 開くポート |

## 2. 管理者を作る

1. ブラウザで `http://<サーバーの IP>:7842/` を開くと、初回の設定の画面が出ます
2. トークンを入れます。サーバーの上で次のように読めます

   ```bash
   cat data/setup-token.txt
   ```

3. ユーザー名とパスワード（8 文字以上）を決めると、そのままログインした状態になります。トークンは消えます

次は [使い方](guide.md) へ。

## 3. HTTPS で開く（任意）

スマートフォンのホーム画面に置いて使うときや、iPhone でファイルを保存するときは HTTPS が要ります。Tailscale を使うなら、
サーバーの上で次のようにすると、設定を足さずに HTTPS で開けます。

```bash
tailscale serve --bg --https=8443 http://127.0.0.1:7842
```

ほかのリバースプロキシを使うときの設定は [auth-operations.md](auth-operations.md#本番のアクセス経路とセッション-cookie) にあります。

## 4. GPU で動画を変換する（任意）

AMD か Intel の GPU があれば、画質を下げた再生の変換を任せられます（NVIDIA には対応していません）。`compose.yaml` の
`texture-archive` に次を足します。`107` は、`getent group render` で出る番号に置き換えてください。

```yaml
    devices:
      - /dev/dri:/dev/dri
    group_add:
      - '107'
    environment:
      - TA_VAAPI_DEVICE=/dev/dri/renderD128
```

起動し直して、ログに `Video transcoding uses the GPU` が出れば有効です。無くても CPU で変換します。

Raspberry Pi などの arm64 の機械に付いている変換の回路には対応していないので、CPU で変換します。非力な機械では、画質を下げた
再生が追いつかないことがあります。

## 更新する

起動するとデータベースが新しい版に合わせて更新され、**古い版には戻せません**。先に控えを取ってください
（[backup.md](backup.md)）。

```bash
docker compose pull
docker compose up -d
```

版を固定したいときは、`compose.yaml` の 2 か所の `:latest` を同じ版（例 `:0.1.0`。Git のタグと違い `v` は付かない）に
書き換えます。`:0.1` のように 2 つ目の数字までにすると、その中の新しい版だけを追います。

## 手持ちのファイルをまとめて取り込む（任意）

サーバーに既にあるファイルを、アップロードせずに作品として登録できます。

1. `compose.yaml` の `texture-archive` の `volumes` にあるコメントの行を外し、置き場所を書く。
   `:ro`（読み取り専用）を付けたままなら、元のファイルが変わることはない

   ```yaml
   - /srv/old-files:/import:ro
   ```

2. `TA_UID` のユーザーが、その場所を読めるようにする（フォルダには実行の権限も要る）
3. `docker compose up -d` で作り直し、管理者で「取り込み → フォルダインポート」を開く

複製で増える容量は、ファイルシステムによって変わります。Btrfs・XFS（reflink 有効）・ZFS で、移行元とデータの置き場所が同じ
ボリュームにあれば、ほとんど増えません。ext4 など、それ以外では作品の大きさの分だけ増えます。漫画・CG のバラ画像は cbz に
まとめ直すので、どの環境でもその分は増えます。最初は小さなフォルダで試してください。

移行元には NFS や SMB のドライブも使えます（データの置き場所には使えません）。

### 取り込んだ元ファイルを消す（任意）

「フォルダインポート → 元ファイルの片付け」で、取り込み済みの元ファイルをフォルダごとに消せます。保存先と比べ、一致したものだけを消します。
比べ方は、中身を全部読む（既定）か、大きさだけを見るかを選べます。大きさだけなら速く終わりますが、中身が壊れていても気づけません。
**消したファイルは、アプリからは戻せません。**

1. 移行元の控え（スナップショットなど）を取る
2. `compose.yaml` の `/import` の行から `:ro` を外し、`TA_UID` のユーザーがその場所に書き込めるようにして、
   `docker compose up -d` で作り直す
3. 小さなフォルダで試してから、残りを消す。途中で止めても、後から続きを行える
4. 終わったら `:ro` を付け直して、もう一度作り直す

作品のデータの置き場所（`TA_DATA_DIR`）を含むフォルダや、その中を `/import` につながないでください。

## 消す

```bash
docker compose down
```

データは `TA_DATA_DIR` に残ります。要らなければフォルダごと消してください。

## ソースからビルドする

自分で変えたものを動かすときの手順です。

```bash
git clone https://github.com/SugarEeny/texture-archive.git && cd texture-archive
mkdir -p data
printf 'TA_UID=%s\nTA_GID=%s\n' "$(id -u)" "$(id -g)" > .env
docker compose up -d --build
```

このときは、ポートを変える名前が `TA_PORT` ではなく `PORT` になります。ほかに変えられる値は `.env.example` にあります。
自分でビルドしたものは、設定の「このアプリについて」の版が「開発版」になります。

## 困ったとき

| 症状 | 見るところ |
|---|---|
| 起動と停止を繰り返す。ログに `unable to open database file` | データの置き場所の持ち主と `TA_UID` / `TA_GID` が違う。`sudo chown -R <UID>:<GID> <データの置き場所>` で直す |
| `no matching manifest` でイメージを取れない | 32 ビットの OS か、arm64 で `0.1.0` を指定している。64 ビットの OS にするか、新しい版を指定する |
| 保存すると「不正なオリジンです」 | 間のプロキシが Host を書き換えている。開いている URL を環境変数 `ALLOWED_ORIGIN` に足す |
| パスワードを忘れた | `docker compose exec texture-archive node dist/server/server/scripts/authReset.js --username <名前> --password <新しいパスワード>` |
| アップロードが終わらない | `docker compose logs tusd` を見る。`waiting for /app/data/.tusd-hook-secret` が続くなら、データの置き場所の持ち主を疑う |

ログを人に渡すときは、初回の設定のトークンと、tusd のログに出る通知先の URL を伏せてください。
