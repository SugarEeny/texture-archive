# tusd-mdc

mdc 用にフォークした [tusd](https://github.com/tus/tusd) **v2.10.4**（`github.com/tus/tusd/v2` / 要 Go 1.26.11+）。
**TUS checksum 拡張（per-chunk SHA-256 検証）**をパッチ実装している。upstream には PR せず、リポジトリ内 vendor コピーとして取り込む方針。

> このディレクトリは Track B の `docker-compose.yml` からビルドコンテキスト `./third_party/tusd-mdc` として参照される想定。
> upstream の元 README は `LICENSE.txt`（MIT）と共に本フォークにも適用される。

---

## 何をパッチしたか

upstream tusd v2 は checksum 拡張未実装。以下を `pkg/handler/unrouted_handler.go` と `pkg/handler/config.go` に追加した（差分は全て `// mdc patch:` コメント付き）。

1. **OPTIONS 広告**: `Tus-Extension` に `checksum` を追加、`Tus-Checksum-Algorithm: sha256` ヘッダを返す。
2. **PATCH（および creation-with-upload の POST）本体で per-chunk 検証**（`writeChunk`）:
   - リクエストの `Upload-Checksum: <algo> <base64digest>` を読む。
   - ヘッダ無し → 従来動作（検証スキップ = クライアント側 checksum OFF と互換）。
   - `c.body` を `io.TeeReader(c.body, sha256)` でラップし、**ストア書込と同時にストリームでハッシュ計算**（チャンクを丸ごとメモリに載せないのでメモリはチャンクサイズ非依存で一定）。
   - チャンク末尾で `base64(SHA-256)` を送信値と照合。
3. **不一致 → 460**: 当該チャンクを元オフセットへ巻き戻し（FileStore の実ファイルを `os.Truncate(binPath, offset)`）、**オフセットを前進させず HTTP 460 を返す**。クライアントは壊れたチャンクだけ再送すればよい（TUS checksum 拡張のセマンティクス）。
   - FileStore は次リクエスト時にオフセットを実ファイルサイズ（`stat.Size()`）から導出するため、truncate だけでオフセット巻き戻しが完結する（`.info` へのオフセット永続化は無い）。バイナリパスは `FileInfo.Storage["Path"]` から取得（FileStore 前提）。
4. **未対応 algo / 不正ヘッダ → 400**（`ERR_CHECKSUM_ALGORITHM_NOT_SUPPORTED`）。対応 algo は `sha256`（推奨・広告対象）と `sha1`（互換用に受理）。
5. **CORS デフォルト**に `Upload-Checksum`（AllowHeaders）と `Tus-Checksum-Algorithm`（ExposeHeaders）を追加（Express プロキシ経由なら同一オリジンで通常は無関係だが念のため）。

パッチしたファイル: `pkg/handler/unrouted_handler.go` / `pkg/handler/config.go`（他は upstream v2.10.4 のまま）。

このほか、イメージに添えるライセンス文を集める `collect-licenses.sh`、入っている Alpine の部品の一覧を作る `list-alpine-packages.sh`（本体の
`Dockerfile` も使う）、GPL-2.0 の全文 `licenses/GPL-2.0.txt`（Alpine の部品用）を足した。
イメージの中では `/usr/share/licenses/` にある。

`go test ./pkg/handler/` では、上の広告ヘッダー（`checksum` / `Upload-Checksum` / `Tus-Checksum-Algorithm`）を知らない
upstream のテストが落ちる（`TestConcat/ExtensionDiscovery`・`TestCORS` の 2 件・`TestOptions` の 3 件・
`TestTerminate/ExtensionDiscovery`）。それ以外が落ちたら退行を疑う。

---

## Docker ビルド / 起動

```sh
# ビルド（リポジトリルートから）: 検証済み・イメージ約 71MB
docker build -t mdc-tusd:local ./third_party/tusd-mdc

# 起動例（mdc の想定構成: 内部ポート 1080・base-path /api/upload/・post-finish フックのみ）
docker run --rm -p 1080:1080 -v "$PWD/data":/data mdc-tusd:local \
  -host 0.0.0.0 -port 1080 \
  -base-path /api/upload/ \
  -upload-dir /data/.tusd_uploads \
  -behind-proxy \
  -hooks-http http://host.docker.internal:7842/internal/tusd-hooks \
  -hooks-enabled-events post-finish
```

- multi-stage ビルド: `golang:1.25-alpine` で `CGO_ENABLED=0` の**完全静的バイナリ**を生成 → `alpine:3.20` 上へコピー。`ENTRYPOINT ["tusd"]`（フラグは compose / run 側で渡す）。
- コンテナ内ユーザは `tusd`(uid 1000)。`-upload-dir` は共有ボリューム側に書込権限が要る（`.staging` と同一 FS に置けば rename がアトミック）。
- ローカルに Go がある場合の直ビルドは `go build -o tusd ./cmd/tusd`（Go 1.25.8+）。

---

## v2 の正確な CLI フラグ（`tusd -help` で確認済み）

Track B で使う主なもの（全て `-flag value` 形式 / `--flag` も可）:

| フラグ | 既定値 | 用途 |
|---|---|---|
| `-host` | `0.0.0.0` | バインドホスト（dev は `127.0.0.1`） |
| `-port` | `8080` | バインドポート（mdc 内部は `1080` を想定） |
| `-unix-sock` | （空） | TCP の代わりに UNIX ソケット待受 |
| `-base-path` | `/files/` | HTTP のベースパス（例: `/api/upload/`） |
| `-behind-proxy` | `false` | `X-Forwarded-*` を尊重（Express リバースプロキシ配下では **有効化**） |
| `-upload-dir` | `./data` | FileStore の保存先ディレクトリ |
| `-max-size` | `0`(無制限) | 単一アップロードの最大バイト数 |
| `-network-timeout` | `1m0s` | リクエスト読取/レスポンス書込のタイムアウト |
| `-hooks-http` | （空） | フック送信先の HTTP エンドポイント（例: `http://express:7842/internal/tusd-hooks`） |
| `-hooks-enabled-events` | `pre-create,post-create,post-receive,post-terminate,post-finish` | 有効フックイベント。**mdc は `post-finish` のみで十分** |
| `-hooks-http-forward-headers` | （空） | クライアント → フックへ転送するリクエストヘッダ名（共有シークレット等） |
| `-hooks-http-timeout` | `15s` | フック HTTP のタイムアウト |
| `-hooks-http-retry` | `3` | フック 500/タイムアウト時のリトライ回数 |
| `-hooks-http-backoff` | `1s` | リトライ間隔 |
| `-disable-download` | `false` | GET ダウンロードエンドポイント無効化（内部専用なら有効化推奨） |
| `-disable-termination` | `false` | termination 拡張の無効化 |
| `-cors-allow-origin` | `.*` | 許可オリジンの正規表現 |
| `-log-format` | `text` | `text` または `json` |

> フックはディレクトリ(`-hooks-dir`)・gRPC(`-hooks-grpc`)・プラグイン(`-hooks-plugin`)も選べるが、mdc は HTTP フック(`-hooks-http`)を使う。

---

## post-finish フックの HTTP payload（実物・キャプチャ済み）

tusd → `POST <hooks-http>` に `Content-Type: application/json` で以下の JSON body が届く。**実際にフック受信して取得した実物**（`contentId=test-content, slotIndex=0, filename=test.bin` をメタデータに付与した例）:

```json
{
  "Type": "post-finish",
  "Event": {
    "Upload": {
      "ID": "c07e4e94c991321587861353d4e9d6cb",
      "Size": 40,
      "SizeIsDeferred": false,
      "Offset": 40,
      "MetaData": {
        "contentId": "test-content",
        "filename": "test.bin",
        "slotIndex": "0"
      },
      "IsPartial": false,
      "IsFinal": false,
      "PartialUploads": null,
      "Storage": {
        "InfoPath": "/data/c07e4e94c991321587861353d4e9d6cb.info",
        "Path": "/data/c07e4e94c991321587861353d4e9d6cb",
        "Type": "filestore"
      }
    },
    "HTTPRequest": {
      "Method": "PATCH",
      "URI": "/files/c07e4e94c991321587861353d4e9d6cb",
      "RemoteAddr": "127.0.0.1:43674",
      "Header": {
        "Content-Length": ["20"],
        "Content-Type": ["application/offset+octet-stream"],
        "Host": ["127.0.0.1:1080"],
        "Tus-Resumable": ["1.0.0"],
        "Upload-Checksum": ["sha256 okJexSC1mBD9P5eqJTPSwFjN88PcHbyJrUVzHCtfARI="],
        "Upload-Offset": ["20"],
        "User-Agent": ["curl/8.20.0"]
      }
    }
  }
}
```

Track B（`tusdHooks.ts`）が使う主なフィールド:

- `Event.Upload.ID` — アップロード ID。FileStore のバイナリファイル名（拡張子なし）と一致。
- `Event.Upload.MetaData` — `Upload-Metadata` ヘッダ由来（クライアントが **key と base64 値のペアをカンマ区切り**で送る。tusd 側で base64 デコード済みの文字列がここに入る）。mdc は `contentId` / `slotIndex`(既定 0) / `filename` を格納する想定。
- `Event.Upload.Storage.Path` — 保存済みバイナリの実ファイルパス（例 `/data/<ID>`）。ここから `.staging/<contentId>/slot_<n>/<filename>` へ rename する。
- `Event.Upload.Storage.InfoPath` — サイドカー `.info` ファイルのパス（例 `/data/<ID>.info`）。rename 後に削除する。
- `Event.Upload.Size` / `Offset` — post-finish 時は `Offset == Size`（完了）。

**フックのレスポンス**: tusd は `200` + `Content-Type: application/json` + JSON body（空 `{}` で可）を期待する。JSON を返さないとエラーログが出るが post-finish 自体は失敗扱いにならない（アップロードは既に完了済み）。共有シークレット検証は `-hooks-http-forward-headers` で任意ヘッダを転送して実装できる。

> 注: フィールド名は **PascalCase**（`Upload` / `MetaData` / `Storage` / `HTTPRequest`）。tus-js-client のクライアント側 JSON とは別物なので注意。

---

## checksum リクエスト / レスポンス仕様

**クライアント → tusd（PATCH / creation-with-upload の POST）**

```
Upload-Checksum: sha256 <base64(SHA-256(チャンクのバイト列))>
```

- 値は `<algo><SP><base64digest>` の 2 トークン。algo は `sha256`（推奨）。base64 は標準（URL-safe でない）。
- ヘッダ**無し**なら検証スキップ（従来動作）。

**tusd → クライアント（レスポンス）**

| 状況 | ステータス | 備考 |
|---|---|---|
| checksum 一致（または未検証） | `204 No Content` | `Upload-Offset` 前進 |
| checksum 不一致 | **`460`** (`ERR_CHECKSUM_MISMATCH`) | **オフセット前進せず**・当該チャンクはディスク上も巻き戻し済み。**同じチャンクを再送**すれば回復 |
| 未対応 algo / 不正な `Upload-Checksum` 形式 | `400` (`ERR_CHECKSUM_ALGORITHM_NOT_SUPPORTED`) | オフセット前進せず |

- Track C は tus-js-client の `onShouldRetry` で **460 を retryable 扱い**にして当該チャンクを再送する。
- OPTIONS レスポンスで対応を広告:
  - `Tus-Extension: creation,creation-with-upload,checksum,termination,concatenation,creation-defer-length`
  - `Tus-Checksum-Algorithm: sha256`

---

## 自己検証（このフォークで実施済み）

`node:20-alpine` + 静的ビルド済みバイナリ、および `mdc-tusd:local` イメージで以下を確認:

1. OPTIONS に `Tus-Extension: ...,checksum` と `Tus-Checksum-Algorithm: sha256`（実イメージでも確認済み）。
2. 正しい `Upload-Checksum: sha256 <b64>` で PATCH → `204`、オフセット前進（20→40 で完了）。
3. 誤った checksum → `460`、`Upload-Offset` は 0 のまま・実ファイルも 0 バイトへ巻き戻し。
4. 同一チャンクを正しい checksum で再送 → `204` で回復（遅延なし）。
5. `md5` 等の未対応 algo / 不正ヘッダ → `400`（未完了アップロード上で writeChunk に到達する場合）。
6. ヘッダ無し → `204`（従来動作）。
7. 完了時に post-finish フックが上記 payload で発火。

> SHA-256 base64 は `openssl dgst -sha256 -binary <chunk> | openssl base64 -A` で算出（Web Crypto / Go stdlib と一致）。
> 注: 既に完了したアップロード（`Offset == Size`）への PATCH は writeChunk に到達する前に 204 で短絡されるため、checksum 検証は走らない（TUS 仕様どおり）。

---

## 更新（upstream 追従）手順

1. `git clone --depth 1 --branch <tag> https://github.com/tus/tusd` で新バージョンを取得し `.git` を削除。
2. `// mdc patch:` の付いた差分（`unrouted_handler.go` / `config.go`）を移植。
3. `docker build -t mdc-tusd:local ./third_party/tusd-mdc` で再ビルド → 上記自己検証を再実行。
