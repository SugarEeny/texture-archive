# 導入の手順（Docker）

Linux の PC やサーバーに Docker で入れる手順です。TrueNAS では [deploy-truenas.md](deploy-truenas.md) を見てください。

## 必要なもの

- Docker と Docker Compose（`docker compose version` が通ること）
- x86_64（amd64）の Linux。**配布しているイメージは amd64 だけです**。Raspberry Pi や Apple シリコンの Mac など arm64 の
  機械では、下の「ソースからビルドする」で入れます
- 作品を置くディスクの空き。イメージだけで約 2.5 GB 使います
- データの置き場所は、その機械に直接つながったディスクにすること。**NFS や SMB のネットワークドライブに置くと
  データベースが壊れます**

> **インターネットへ直接公開しないでください。** 家の中の LAN か、Tailscale などの VPN の中で使う前提で作っています。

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

## 更新する

起動するとデータベースが新しい版に合わせて更新され、**古い版には戻せません**。先に控えを取ってください
（[backup.md](backup.md)）。

```bash
docker compose pull
docker compose up -d
```

版を固定したいときは、`compose.yaml` の 2 か所の `:latest` を同じ版（例 `:0.1.0`。Git のタグと違い `v` は付かない）に
書き換えます。`:0.1` のように 2 つ目の数字までにすると、その中の新しい版だけを追います。

## 消す

```bash
docker compose down
```

データは `TA_DATA_DIR` に残ります。要らなければフォルダごと消してください。

## ソースからビルドする

arm64 の機械や、自分で変えたものを動かすときの手順です。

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
| `no matching manifest` でイメージを取れない | amd64 以外の機械。「ソースからビルドする」で入れる |
| 保存すると「不正なオリジンです」 | 間のプロキシが Host を書き換えている。開いている URL を環境変数 `ALLOWED_ORIGIN` に足す |
| パスワードを忘れた | `docker compose exec texture-archive node dist/server/server/scripts/authReset.js --username <名前> --password <新しいパスワード>` |
| アップロードが終わらない | `docker compose logs tusd` を見る。`waiting for /app/data/.tusd-hook-secret` が続くなら、データの置き場所の持ち主を疑う |

ログを人に渡すときは、初回の設定のトークンと、tusd のログに出る通知先の URL を伏せてください。
