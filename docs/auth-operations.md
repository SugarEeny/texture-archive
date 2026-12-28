# 認証 運用ガイド

## 初回セットアップ

サーバー起動時に `users` テーブルが空の場合、**管理者ユーザーは自動作成されません**。代わりに
**ワンタイムのセットアップトークン**が発行され、ブラウザから初回の管理者アカウントを作成します。

トークンの所持がサーバー本体（起動ログ / `data` ディレクトリ）へアクセスできることの証明になるため、
セットアップ画面が誰から見えても、第三者に先回りしてアカウントを作られることがありません。

### 手順

1. サーバーを起動する

   ```bash
   docker compose up -d   # 開発では npm run dev
   ```

2. トークンを取得する。**起動ログ**と **`data/setup-token.txt`** の両方に出力されます。

   ```
   [WARN] [authBootstrap] setup_token_issued
          { token: 'KvflkvSm2oUH...', file: '/path/to/data/setup-token.txt' }
   ```

   ```bash
   cat data/setup-token.txt
   ```

3. ブラウザで開くとセットアップ画面が表示されるので、トークン・ユーザー名・
   パスワード（8 文字以上）を入力する

4. 作成すると **そのままログイン状態** になり、`data/setup-token.txt` は自動的に削除される

### トークンの性質

| 項目 | 仕様 |
|---|---|
| 生成 | `crypto.randomBytes(32)`（base64url / 43 文字） |
| 有効期限 | **なし**。セットアップが完了するまで有効 |
| 再起動 | ファイルが残っていれば **同じトークンを維持**（控えた値が無効にならない） |
| 使用回数 | 1 回のみ。成功時に削除（失敗時は残るのでやり直せる） |
| パーミッション | `0600`（所有者のみ読み書き） |
| git | `.gitignore` 済み |

---

## パスワードのリセット

CLI でいつでも変更できます（実体は `server/scripts/authReset.ts`）。

```bash
# 開発機
npm run auth:reset -- --username admin --password newpassword

# Docker（本番イメージには npm スクリプト用の tsx が無いので、ビルド済みの JS を直接動かす）
docker compose exec texture-archive node dist/server/server/scripts/authReset.js --username admin --password newpassword
```

- `--username` を省くと `admin`。パスワードは 8 文字以上
- **そのユーザーのセッションだけ**無効化されます（そのユーザーでログイン中のブラウザは再ログインが必要。他のユーザーはそのまま）
- 無効化されていたユーザーは有効に戻ります
- ユーザーが存在しない場合は **admin として**新規作成します
- 成功は終了コード 0、失敗（引数不足・短すぎるパスワード等）は 1

---

## セットアップトークンの取り扱い

- `data/setup-token.txt` は `.gitignore` 済みでコミットされません
- パーミッションは `0600` で作成されます
- セットアップ完了時に自動削除されます。**残っている場合はまだ初回セットアップが未完了です**
- 手動で削除した場合、`users` が空であればサーバー再起動で新しいトークンが発行されます
- `ADMIN_USERNAME` / `ADMIN_PASSWORD` 環境変数は **廃止** しました。平文のパスワードを
  `.env` やプロセス環境に残さないためで、アカウント作成は初回セットアップ画面か
  `npm run auth:reset` に一本化されています

---

## アップロードの完了通知の共有シークレット

tusd がアップロードの完了を Express へ知らせる口（`/internal/tusd-hooks/<シークレット>`）はログインの外にあり、
Express のポートに届く端末なら誰でも POST できる。そのため本番では URL のパスに載せた共有シークレットで照合する。

- **設定は不要**。`TUSD_HOOK_SECRET` が空なら、初回起動で `data/.tusd-hook-secret`（`0600`）を作って使う。
  compose の tusd はこのファイルができるまで待ってから読む（`server/helpers/tusdHookSecret.ts` と `docker-compose.yml`）
- 自分で決めたいときだけ `.env` に `TUSD_HOOK_SECRET=<値>` を書く（Express と tusd の両方に同じ値が渡る）。
  使える文字は英数字と `. _ ~ -`
- 値を変えたいときは、ファイルを消して両方のコンテナを再起動する（`docker compose restart`）。片方だけだと値がずれて、
  完了通知が 403 で断られアップロードが確定しない
- tusd は起動時のログに通知先の URL（シークレットを含む）を出す。ログを人に渡すときは伏せる
- 開発（`npm run dev`）は環境変数だけを見て、空なら照合しない

---

## 本番のアクセス経路とセッション Cookie

ブラウザは `Secure` 付き Cookie を非 HTTPS のオリジンでは保存も送信もしません。そのため本番
（`NODE_ENV=production`）の既定では、**HTTPS で来た要求にだけ `Secure` を付けます**（`COOKIE_SECURE` が空のとき）。
HTTPS かどうかは `req.secure` か、`X-Forwarded-Proto` の先頭が `https` かで見ます。

| ブラウザから開く URL | 既定（空）での結果 |
|---|---|
| `https://<host>.<tailnet>.ts.net:8443`（`tailscale serve`） | **動く**。`X-Forwarded-Proto: https` が付くので Secure 付き |
| リバースプロキシで TLS 終端（`https://...`） | **動く**。プロキシが `X-Forwarded-Proto: https` を付ければ Secure 付き。あわせて `TRUST_PROXY` を設定する |
| `http://192.168.x.x:7842` / `http://nas.local:7842` / `http://100.x.x.x:7842` | **動く**。Secure 無し |
| `http://localhost:7842`（サーバー機の上で直接） | **動く** |

`X-Forwarded-Proto` は `TRUST_PROXY` を通さず、**この判定のためだけに生で読みます**。決まるのはその応答の
Set-Cookie に `Secure` を付けるかだけで、嘘の `https` を名乗っても、送った本人の Cookie が HTTP で捨てられるだけだからです。
起動時に `Server started` の `cookieSecure: 'auto'`、ログインのたびに `session_cookie_issued { secure }` が info で出ます。

### COOKIE_SECURE で固定する

| 値 | 動き |
|---|---|
| 空（既定） | 本番は上の自動判定。開発は付けない |
| `true` / `1` | 常に付ける。HTTPS だけで使うと決めているとき |
| `false` / `0` | 常に外す。起動時に `session_cookie_secure_disabled` の警告が出る |

- `false` は以前の「LAN の HTTP でもログインできるようにする」設定です。今は既定で両立するので要りません。
  外すと HTTPS で受け取った Cookie も同じホスト名の HTTP へ送られうるので、残す理由が無ければ空にしてください
- 打ち間違い（`Flase` など）で意図せず Secure が外れないよう、**解釈できない値は既定に倒します**。
  受け付けるのは `true` / `1` / `false` / `0`（大文字・前後の空白は許容）

### Tailscale（HTTPS）と LAN（HTTP）を両立させる

NAS に置いて、外からは `tailscale serve` の HTTPS、家の中では LAN の IP の HTTP で開く運用は、
**`.env` に何も書かずに**両立できます（`COOKIE_SECURE` / `ALLOWED_ORIGIN` / `TRUST_PROXY` は空のまま）。

- **Cookie**: 上の自動判定で、Tailscale 側は Secure 付き、LAN 側は Secure 無しで発行される
- **書き込みの Origin の検査**: 本番では、Origin のホストとポートが要求の `Host` ヘッダーと同じなら
  同じサイトからの要求として受け付ける（`server/helpers/requestOrigin.ts` の `isSameHostOrigin`）。
  `tailscale serve` は `Host` を書き換えずに中継する（2026-11-18 に実機で確かめた）ので、どちらの URL で開いても
  保存できる。`ALLOWED_ORIGIN` は、それ以外の出所から書き込むとき（ブラウザ拡張の `chrome-extension://<ID>` など）
  だけ足す追加の許可リスト。拒否したときは `origin_rejected { origin, host }` が warn で出る
- **`TRUST_PROXY` は空のまま**: LAN の端末はプロキシを通さず直接つながるので、ここで
  X-Forwarded-For を信用すると、LAN 側から送信元の IP を偽ってログイン試行の回数制限をすり抜けられる。
  空のままだと Tailscale 経由の人は全員同じ送信元に見えて回数制限を共有するが、1 人で使うなら問題ない
- アップロード（tusd）も両方の経路で動く。tusd が返す続きの URL は、サーバーが相対パスに直してから返す
  （`server/routes/upload.ts` の `normalizeProxyLocation`）

同じホストを許す検査の限界: DNS rebinding（攻撃者の名前を NAS の IP へ向け直す）では Host も Origin も攻撃者の
名前になって一致するので、検査は通ります。ただし Cookie は NAS の名前に結びついていて送られないため、
ログインが要る口は 401 になります。届くのはログインの試行（回数制限あり）と初回セットアップ（ユーザーが 0 人のときだけ、
長いトークンが要る）程度です。これを塞ぐには Host の許可リストが要り、「設定なしで動く」と両立しないので採っていません。

経路による違い:

- Cookie はホスト名ごとに別なので、LAN と Tailscale でそれぞれログインが要る
- LAN の HTTP では、HTTPS（安全なオリジン）が前提の機能が使えない。iOS のファイル保存（共有シート）や
  ホーム画面アプリ（PWA）の一部など。外から・スマホから使うときは Tailscale 側で開く
- TrueNAS の Tailscale アプリから `tailscale serve --https=8443` でコンテナのポートへ流せることを
  実機で確かめた（2026-11-18。443 番は TrueNAS の管理画面が使っているので 8443 番。手順は
  `docs/deploy-truenas.md`「5. Tailscale で HTTPS にする」）

---

## セッションの仕様

| 項目 | 仕様 |
|---|---|
| 有効期限 | 30 日（スライディング：残り 23 日未満で自動延長） |
| Cookie | `ta_session` / HttpOnly / SameSite=Lax / Secure（既定は本番で HTTPS の要求のときだけ。`COOKIE_SECURE` で固定可） |
| ブルートフォース対策 | 同一 IP から 5 回/15 分を超えると 429 |
| CSRF 対策 | SameSite=Lax + Origin ヘッダー検証（同じホスト、または `ALLOWED_ORIGIN`） |

---

## API キー

ブラウザ以外のクライアント（フォトフレーム・Chrome 拡張・自作アプリ）から接続するための鍵。
**設定 → API キー** から各ユーザーが自分で発行します。

### 仕様

| 項目 | 仕様 |
|---|---|
| 発行者 | 各ユーザー（自分のキーのみ一覧・失効できる） |
| 権限 | **持ち主の権限 ∩ キーのスコープ**。持ち主以上の権限は持てない |
| 保存 | SHA-256 ハッシュのみ。**生トークンは発行時に1回だけ表示** |
| 送信 | `Authorization: Bearer <token>` |
| クエリ | `?api_key=<token>` は **GET かつ配信系（ページ画像・動画・音声・文書・サムネイル）のみ** |
| 失効 | 一覧から「失効させる」。即時反映される |
| 視聴制限 | 持ち主の MaturityRating 制限をそのまま継承（キーでは回避できない） |

### 使い方

```bash
# 通常の API 呼び出し
curl -H "Authorization: Bearer ta_xxxxx" http://localhost:7842/api/contents

# <img> / <video> に直接埋め込む場合だけクエリが使える
<img src="http://localhost:7842/api/contents/123/page/1?api_key=ta_xxxxx">
```

> **注意**: クエリのキーはブラウザ履歴・共有リンクに残ります。ヘッダーを付けられる
> クライアントではヘッダーを使ってください。

### 用途別の目安

| 用途 | スコープ |
|---|---|
| フォトフレーム | 作品情報の取得 / 作品リソースの取得 / サムネイルの取得 |
| 読書アプリ | 上記 + 進捗の取得・記録 / マイリストの取得・編集 |
| 取り込み（Chrome 拡張） | 作品情報・マスタの取得と編集 / アップロード（**admin のみ**） |
| 統計ダッシュボード | 統計の取得（金額は別スコープなので含まれない） |

> 作品・マスタ・アップロードの**書き込みは role='user' では行えない**ため、
> 取り込み用のキーは admin ユーザーが発行する必要があります（方式A の帰結）。

### 失効させたいとき

- 個別: 設定 → API キー → 「失効させる」
- そのユーザーの全キー: 管理 → ユーザー管理でユーザーを無効化する（キーも無効になる）
- パスワード変更では失効しません（API キーは独立した資格情報のため）

---

## トラブルシューティング

### ログインできない

1. パスワードをリセットする（「パスワードのリセット」節。Docker ではコンテナ内で実行）
2. ブラウザの Cookie（`ta_session`）を削除してから再試行する

### セットアップトークンを見失った

`data/setup-token.txt` を確認してください。ファイルごと消してしまった場合は、`users` が
空であればサーバーを再起動すると新しいトークンが発行されます。既にユーザーが存在する場合は
セットアップは不要なので、`npm run auth:reset -- --username admin --password newpassword`
でパスワードを設定してください。

### セッションが突然切れる

- サーバー再起動では既存セッションは維持されます（DB に保存済み）
- パスワードのリセット（`npm run auth:reset` / Docker では上記の `node dist/...`）を実行した場合は、**そのユーザーの**セッションが失効します
