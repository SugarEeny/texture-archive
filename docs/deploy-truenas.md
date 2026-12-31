# TrueNAS へ出す手順

TrueNAS SCALE 25.10 で、**画面の操作だけで**入れて更新する。TrueNAS は「Install via YAML」に貼った compose の定義
（`deploy/truenas/*.yaml`）で、配布しているイメージを取ってくる。環境変数は書かなくても動く。
TrueNAS 以外の Linux では `docs/install.md` を見る。

> **確かめたこと**（TrueNAS 25.10、2026-11-19）: この手順どおりに画面から入れ、環境変数なしで LAN の HTTP と
> Tailscale の HTTPS の両方でログイン・保存・動画の再生ができた。GPU の変換・画面のシェルでの計測も通った。
> NAS を再起動すると、アプリも `tailscale serve` の設定も自動で戻った。イメージの更新も YAML の書き換えで
> できた（2026-12-26。「更新するとき」の 3.）。

例の値（自分の環境に読み替える）:

| 例 | 意味 |
|---|---|
| `tank` | プール名 |
| `/mnt/tank/texture-archive-data` | データ専用の dataset（DB・作品ファイル・設定。スナップショットの対象） |
| `192.168.1.10` | NAS の LAN の IP |

---

## 1. NAS の下ごしらえ（画面で）

1. **Apps を有効にする**: Apps の画面で、アプリ用のプールを選ぶ
2. **データの dataset を作る**: `tank/texture-archive-data`。**Dataset Preset は Generic**（SMB にしない）
   - SMB の Preset は NFSv4 ACL で、ACL の付いたファイルへの `chmod` が拒まれることがある。
     このアプリは起動時にフックのシークレット（`.tusd-hook-secret`）とセットアップトークンを 0600 に
     `chmod` するので、拒まれると起動が止まる
   - **持ち主を `apps`（568:568）にする**: dataset の Edit Permissions で Owner と Group を `apps` にして保存する。
     コンテナは root ではなく 568 で動くので、作ったままの root の持ち主だと書き込めない（症状は「困ったとき」）
   - SMB で中を見たいなら、Generic のままで共有を足す。**読み取り専用にする**のを勧める。
     動いている間に DB を開く・写す・消すのは危ない（`docs/backup.md`「SMB 越しに `data/` を触るとき」）
3. **スナップショットの定期実行**（任意）: Data Protection → Periodic Snapshot Tasks で
   `tank/texture-archive-data` を対象にする（例: 1 時間ごとに 2 週間分 + 1 日ごとに 3 か月分）。
   本番のバックアップはこれが正（`docs/backup.md`「NAS（ZFS）のスナップショット」）

## 2. イメージについて

イメージは `ghcr.io/sugareeny/texture-archive`（本体）と `ghcr.io/sugareeny/texture-archive-tusd`（アップロードの受け口）。
公開しているので、ログインやトークンの登録は要らない。x86_64（amd64）と arm64 に対応している（`0.1.0` は amd64 だけ）。

- `:latest` は最新の版、`:0.1.0` のような番号はその版に固定する。貼る YAML は `:latest` を使う

## 3. インストールする（画面で）

1. Apps → Discover Apps → **Custom App の右の ⋮** → **Install via YAML**
2. アプリ名は `texture-archive`
3. `deploy/truenas/texture-archive-gpu.yaml`（GPU で動画を変換するとき。「6. GPU」）か
   `deploy/truenas/texture-archive.yaml`（GPU なし）の中身を貼る。書き換えるのは「← 書き換える」の行だけ:
   - データの dataset のパス（2 か所。同じパス）
   - GPU 版だけ: render グループの番号（Credentials → Groups で、組み込みのグループを表示して `render` の GID を見る）
4. 保存して、状態が Running になるまで待つ（初回はイメージの取得で数分かかる）

**環境変数は書かなくてよい**:

- 保存などの書き込みは、画面を開いた URL と同じホストからの要求を受け付ける（`ALLOWED_ORIGIN` 不要）
- ログインの Cookie は、HTTPS で来たときだけ HTTPS 限定にする（`COOKIE_SECURE` 不要）
- LAN の HTTP（`http://192.168.1.10:7842`）と Tailscale の HTTPS（「5.」）の両方で、そのまま使える
- ブラウザ拡張から書き込むときだけ、YAML のコメントを外して `ALLOWED_ORIGIN=chrome-extension://<ID>` を足す
- 詳しくは `docs/auth-operations.md`「本番のアクセス経路とセッション Cookie」

## 4. 管理者を作る

ブラウザで `http://192.168.1.10:7842/` を開くと（ユーザーが 0 人の間は URL を問わず）セットアップ画面が出る。
トークンは次のどちらかで読む:

- アプリのログ（Apps → Installed でアプリを選び、右の Workloads → Containers の `texture-archive` の行の
  右端のアイコン）の `setup_token_issued` の `token`
- データの dataset の `setup-token.txt`

トークンを入れて管理者を作ると、そのままログインした状態になり、トークンは消える。

動作の確認（小さなファイルで）:

1. LAN の URL でログインできる
2. 漫画（cbz か画像のフォルダ）と動画を 1 つずつ追加して、一覧にサムネが出る
3. 動画を画質を下げて再生する（HLS の変換が動く）

## 5. Tailscale で HTTPS にする

暗号化だけなら、Tailscale に入った端末から `http://<NAS の Tailscale の IP>:7842` で開いても足りる
（Tailscale の中は WireGuard で暗号化される）。HTTPS が要るのは、iPhone のファイル保存（共有シート）や
ホーム画面アプリの一部の機能を使うとき。

1. Tailscale の管理画面（DNS）で **MagicDNS** と **HTTPS Certificates** を有効にする
2. TrueNAS の Apps から Tailscale を入れて tailnet に参加させる
3. NAS の 7842 番を **HTTPS の 8443 番**で流す。今はコマンドが要る（System → Shell で打てる。
   アプリのコンテナ名は `sudo docker ps --format '{{.Names}}' | grep -i tailscale` で見る。TrueNAS 25.10 では
   `ix-tailscale-tailscale-1`）:
   ```bash
   sudo docker exec <tailscale のコンテナ> tailscale serve --bg --https=8443 http://127.0.0.1:7842
   ```
   - 443 番を使わないのは、TrueNAS の管理画面が 443 番を使っているため（`tailscale0` の上でも応答する）。
     443 番を流すと Tailscale から管理画面を開けなくなる。管理画面は HSTS を返すので、一度開いたブラウザは
     この名前を**どのポートでも HTTPS に切り替える** — `http://<名前>.ts.net:7842` の HTTP では開けない
   - TrueNAS の Tailscale アプリはホストのネットワークで動く（NAS 本体に `tailscale0` がある）ので、
     `127.0.0.1:7842` が NAS 上の texture-archive を指す
   - `tailscale serve` は開いた URL のホスト名とポートを書き換えずに中継し、`X-Forwarded-Proto: https` を付ける
     （2026-11-18 に確かめた）。そのため「3.」の既定のまま保存もログインもできる
   - 止めるときは `tailscale serve --https=8443 off`
4. `https://<名前>.<tailnet>.ts.net:8443` で開いて、ログインと保存ができればよい

LAN と Tailscale で Cookie は別なので、それぞれでログインが要る。コマンド無しで HTTPS にするには、アプリに
Tailscale を同梱する形（後回しにした案）が要る。

## 6. GPU で動画を変換する

画質を下げた再生（HLS の変換）と区間リピートの切り出しを、CPU の代わりに GPU（VAAPI）で行う。
読み解き・縮小・圧縮のすべてを GPU で通すので、CPU の弱い NAS ほど効く（9600X の実測で CPU 時間は約 30 分の 1）。
イメージには AMD（`mesa-va-gallium`）と Intel（`intel-media-driver` = Broadwell 以降、`libva-intel-driver` =
それより前）のドライバが入っているので、GPU をコンテナへ渡すだけでよい。NVIDIA には対応していない。

1. 「3.」で GPU 版の YAML を使う（`/dev/dri` を渡し、コンテナのユーザー 568 を render グループに入れる）
2. アプリのログの `[video]` の行を見る。`Video transcoding uses the GPU` が出て、`encoders` に `h264_vaapi`
   （と `hevc_vaapi`）があれば GPU で変換する。並ぶのは GPU が変換できる形式だけで、足りないものがあっても
   異常ではない（9600X の内蔵 GPU は AV1 の変換ができないので `av1_vaapi` は出ない）。
   `VAAPI device is set but not usable` の警告が出て `uses the CPU` になっていたら、装置のパスか
   render グループの番号の違いを疑う
3. 変換の速さを測る（20 秒〜1 分。作品やキャッシュには触らない）。アプリのシェル（Apps → Installed でアプリを選び、
   右の Workloads → Containers の `texture-archive` の行の左端のアイコン）で:
   ```bash
   node dist/server/server/scripts/videoBench.js
   ```
   1080p の試験動画（h264・hevc 10bit・mpeg4）を作り、本番と同じ引数で GPU と CPU の両方で 720p へ変換して表に出す。
   - `読み解き` が `GPU` で、`*_vaapi` の `CPU 時間` が `lib*` よりずっと小さければ GPU で通っている
     （mpeg4 は GPU が読めないので `CPU` でよい）
   - `倍速` が 1x を下回ると、再生に変換が追いつかない。CPU の弱い NAS で `lib*` だけが 1x 前後なら GPU を渡す価値が大きい

- 装置が複数あるときは YAML の `TA_VAAPI_DEVICE` を変える（既定 `/dev/dri/renderD128`）
- GPU が読めない形式の動画（AMD の mpeg4 など）は、読み解きだけ CPU に落ちて変換は続く
- GPU の変換が異常終了したら（4K を超える動画を元の画質で変換して GPU の上限を超えたなど）、CPU でやり直す。
  ログに `GPU transcoding exited abnormally, retrying on the CPU` が出る。同じ動画・画質は以後最初から CPU で変換する
  （コンテナを再起動するまで）
- Intel の GPU は手元で確かめていない。古い世代（Broadwell より前）や、低電力の圧縮しか持たない世代
  （N100 など）で試し変換が通らなければ、CPU で変換する

---

## 7. 別の dataset のファイルをまとめて取り込む

NAS に既にあるファイルを、PC を通さずに作品として登録する。画面は「取り込み → フォルダインポート」（管理者だけ）。

1. **つなぐ**: アプリの Edit で、本体（`texture-archive`）の `volumes` にあるコメントの行を外してパスを書く。
   `:ro`（読み取り専用）を付けたままなら、元のファイルが変わることはない。tusd には足さない

   ```yaml
   - /mnt/tank/old-files:/import:ro
   ```

   場所が複数あるときは `/import` の下に並べる（例 `/mnt/tank/books:/import/books:ro`）。
   dataset の中にさらに dataset があると、親をつないでも中は空に見える。子の dataset も 1 行ずつ足す
2. **読めるようにする**: コンテナは `apps`（568:568）で動く。移行元の dataset の Edit Permissions で、`apps` に
   読み取りと実行（フォルダを開く権限）を足す。持ち主を変える必要は無い
3. **先に採録を集める**: ブラウザ拡張で作品ページを採録しておくと、ID か題名で結びつけられる。
   採録が後からになった分は「照合だけやり直す」で済む（スキャンのし直しは要らない）
4. **少しだけ試す**: 最初は小さなフォルダで 20 件ほど取り込み、作品の画面とかかった時間を確かめてから全体へ進む。
   始める前に、データの dataset のスナップショットを手で 1 つ取っておく

「1 作品とみなす単位」は、ふつうは既定の「ファイルごと」のままでよい（同じフォルダにある同じ ID の連番は 1 作品にまとまる）。
`001.jpg` のような画像がフォルダに分かれて入っている漫画などは「フォルダごと」を選ぶ。

同じ作品のファイルが何か所もあるとき（ID か題名が同じもの）:

- **番号が重ならずに続いていれば、フォルダが違っても 1 作品のページにまとめる**（`_p0`〜`_p2` と `_p3`〜`_p5` など）
- 番号が重なるもの・番号でない名前のもの（`98765432_文字なし.png` など）は**バリアントに分ける案**を出す。
  見て確定するまでは取り込まない。「ID が一致」「題名が一致」の区分では、案をまとめて確定できる
- 同じファイルは 1 つだけ取り込む。見分け方は「かんたんに比べる」（大きさと、先頭・末尾だけ。既定）と「中身を全部比べる」から選ぶ。番号が飛んでいるものは「要確認」になり、無いまま確定もできる
- 案が違っていたら「構成を直す」で、本体・続き・バリアント・取り込まない を選び直す
- まとまるのは 1 回のスキャンの中だけ。分かれているフォルダは、両方を含む親のフォルダをスキャンする

容量について:

- **移行元とデータの dataset が同じプールで、暗号化していなければ、複製しても容量はほとんど増えない**（ZFS のブロック
  クローン）。別のプールや暗号化した dataset では、作品の大きさの分だけ増える
- 漫画・CG のバラ画像は cbz にまとめ直すので、同じプールでもその分は増える
- 空きが少なくなると途中で止まる。空けてから「再開する」で続きから行える

スキャンだけではファイルにも作品にも触らない。取り込みは画面を閉じても続き、アプリを再起動しても続きから再開できる。

### 取り込んだ元ファイルを消す

「フォルダインポート → 元ファイルの片付け」で、取り込み済みの元ファイルをフォルダごとに消せる。保存先と比べ、一致したものだけを消す
（一致しなかったものは、理由と一緒に一覧に残る）。**消したファイルは、アプリからは戻せない。**

消す前の確かめ方は 2 つから選ぶ:

- **中身を全部比べる**（既定）: 元と保存先の両方を最後まで読む。数 TB だと数時間かかる
- **大きさだけ比べる**: ファイルの数と大きさだけを見るので速い。大きさが同じなら、中身が壊れていても気づかずに消す。
  「同じ中身」として取り込まなかったファイルは保存先へコピーしていないので、チェックを外さない限り中身も比べる

1. **移行元の dataset のスナップショットを取る**（Datasets → 移行元の dataset → Create Snapshot）。戻す手段はこれだけ
2. アプリの Edit で `/import` の行の `:ro` を外して保存する。移行元の Edit Permissions で、`apps` に書き込み（Modify）の権限も足す
3. 小さなフォルダを 1 つ選んで消し、作品が開けることを確かめてから、残りを消す。途中で止めても、
   後から続きを行える
4. 終わったら `:ro` と権限を元に戻す

空き容量が増えるのは、スナップショットを消した後。同じプールで複製なしに取り込んだ分は、元と保存先が同じ領域を使っているので、
元を消しても空き容量はほとんど変わらない（cbz にまとめ直した分などは増える）。

データの dataset を含む親や、その中を `/import` につながないこと。

## 更新するとき

起動のたびに DB のマイグレーション（`migrate deploy`）が走るので、**更新の前にスナップショットを撮る**。

1. 新しい版が出ていることを、GitHub の Releases で確かめる
2. NAS の画面（Datasets → データの dataset → Create Snapshot）で手動のスナップショットを撮る
3. Apps → Installed → アプリの **Edit** で、YAML の `image:` 2 か所のタグを新しい版（例 `:0.1.0`。
   Git のタグと違い `v` は付かない）に書き換えて保存する。イメージの取得と再起動は自動で進む（2026-12-26 に確かめた）
   - `:latest` のままで Update のボタンから更新できるかは確かめていない
4. 状態が Running に戻り、画面が開けることを確かめる。GPU を使っているなら「6.」の 3. の計測で新しいコードの
   GPU の動きまで確かめられる

## 戻すとき

1. アプリを Stop する
2. 更新前のスナップショットへ dataset をロールバックする
3. アプリの Edit で、YAML の `image:` 2 か所を前の版（更新の前に書いてあった番号）に書き換えて保存する
   （DB だけ戻して新しいコードで動かすと、新しいマイグレーションがもう一度当たる。それで良ければ 3. は省ける）

詳しい条件は `docs/backup.md`「NAS（ZFS）のスナップショット」。

## 日々の運用

| やること | 場所 |
|---|---|
| ログを見る | Apps → Installed でアプリを選ぶ → 右の Workloads → Containers の行の右端のアイコン |
| 止める / 動かす | Apps の Stop / Start |
| パスワードを忘れた | アプリのシェル（Containers の `texture-archive` の行の左端のアイコン）で `node dist/server/server/scripts/authReset.js --username <名前> --password <新パスワード>`（`docs/auth-operations.md`） |
| DB の控えを手で取る | 管理画面の `/admin/backup` |
| 送信途中で止まったアップロードの残り | 管理画面のストレージ管理の残骸の一覧から消す（自動では消えない） |
| フックのシークレットを変える | `docs/auth-operations.md`「アップロードの完了通知の共有シークレット」 |

- **動いている間は、ホストから DB（`texture-archive.db`）を開かない・写さない**。確かめたいことは画面か
  アプリのシェルで見る
- tusd の起動ログには、シークレットを含む通知先の URL が出る。ログを人に渡すときは伏せる
- NAS を再起動すると、アプリも Tailscale の `serve` の設定も自動で戻る（2026-11-19 に確かめた）
- コンテナは 568:568（TrueNAS の `apps`）で動く。データの置き場所の持ち主もそろえる

## 困ったとき

- **起動と停止を繰り返す**: まずデータの置き場所の持ち主を疑う。ログに
  `unable to open database file: /app/data/texture-archive.db` が出ていたらそれで、tusd は
  `waiting for /app/data/.tusd-hook-secret` を出し続ける。dataset の Edit Permissions で持ち主を `apps` に直して、
  アプリを再起動する
- **保存が 403「不正なオリジンです」になる**: ログの `origin_rejected { origin, host }` を見る。`host` が開いた URL と
  違う（間にプロキシを挟んで Host を書き換えている）なら、その URL を `ALLOWED_ORIGIN` に足す
- **イメージを取れない**: イメージの名前と版の打ち間違い、NAS からインターネットへ出られるかを見る
