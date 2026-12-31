import { GET, N, WRITE, type ScopeRule } from './ruleTypes';

/**
 * 採録の受け皿（ブラウザ拡張）のルール。`apiScopeRules.ts` の RULES の中で、この位置に展開される
 * （順序が本質なので、節ごと動かすときは展開位置も合わせて見る）。§ を足すたびに伸びるので節ごと分けている。
 */
export const INBOX_RULES: readonly ScopeRule[] = [
  // ── 採録の受け皿（ブラウザ拡張） ─────────────────────────────────
  // 作品そのものには触れないので contents:* とは別枠。セグメント境界を `$` / `(\/|$)`
  // で切って `/inboxes/...` のような別パスを巻き込まない（他の総称ルールと同じ流儀）
  //
  // **削除（batch-delete 2種 / :id 単品）は admin。** 拡張の収集プリセット
  // （inbox:read / inbox:write / master:read）のキーで受け皿を空にできてしまう —
  // 拡張は投函するだけで削除までは要らないので、人の作業に限定する。
  //
  // **`batch-delete` は非数値の固定パスなので、GET の総称規則や他の /inbox/collected 系
  // より前に置く**（上から順に試すため。後ろに置くと将来ここへ足す総称規則に先に拾われかねない）。
  {
    methods: WRITE,
    re: /^\/inbox\/collected\/batch-delete(\/preview)?$/,
    scope: 'admin'
  },
  { methods: ['DELETE'], re: new RegExp(`^/inbox/collected/${N}$`), scope: 'admin' },
  // パブリッシャーのプロフィール（受け皿の行）を人が捨てる口も admin。理由は上と同じ
  { methods: ['POST'], re: /^\/inbox\/publisher-profiles\/batch-delete$/, scope: 'admin' },
  { methods: ['DELETE'], re: new RegExp(`^/inbox/publisher-profiles/${N}$`), scope: 'admin' },
  // **完了済みの作品ファイル（束）を人が捨てる口も admin。** 上の単品削除と同じ理由
  // （拡張の収集プリセットのキーで実体を空にできてしまう）。この DELETE は総称ルールに
  // 拾われない（`^/inbox/collected/${N}$` は末尾 `$` でこの URL に一致しない）ので、
  // 書かなければ fail-closed で 403（≠ 権限の穴だが、apiScopeCoverage.test.ts が
  // 「ルール未定義」を検出できるよう明示しておく）
  {
    methods: ['DELETE'],
    re: new RegExp(`^/inbox/collected/${N}/files$`),
    scope: 'admin'
  },
  // **作品ファイルを作品の staging へ置く口は upload:write。** finalize / abort-upload と
  // 同じ枠（ユーザー承認済み D3）。役割は上の requireAdmin で人限定のまま — スコープだけ
  // 「作品の実体を書く」枠に寄せておくと、将来キーの権限を切り分けたくなった時に
  // 「実体操作」と「メタデータの読み書き」が最初から別の軸になっている
  {
    methods: ['POST'],
    re: new RegExp(`^/inbox/collected/${N}/files/stage$`),
    scope: 'upload:write'
  },
  // **別のサイトで持っている作品の照会は inbox:read。** POST だが何も書かない（作品も採録も作らない）。
  // POST なのは題名が長く 50 件を運ぶため。金額を返さない（応答に price 系のキーが無い）ので
  // money:read ではない。照会の口は ちょうど 1 本（下の絵の口を除き、サブパス・他メソッドは null = キーから使えない）。
  // 総称の POST ルール（`/inbox/collected` など）には拾われない位置・形にしてある
  { methods: ['POST'], re: /^\/inbox\/owned-elsewhere$/, scope: 'inbox:read' },
  // 照会の結果に出す作品の絵も inbox:read（GET だけ）。`/media/:id/thumbnail`（media:read）と同じ絵だが、
  // 拡張のキーに media:read を足すと作品の全ページ・動画まで読めるので、絵だけの口を分けた
  {
    methods: GET,
    re: new RegExp(`^/inbox/owned-elsewhere/contents/${N}/thumbnail$`),
    scope: 'inbox:read'
  },
  // **投函（POST）だけに狭める。** 元は WRITE 全体（POST/PUT/PATCH/DELETE）を
  // `inbox:write` にしていたが、それだと将来 `DELETE /inbox/collected`
  // （複数形に見えるパス）を足したときに黙って `inbox:write` を継いでしまう。
  // 動詞を明示的に POST だけへ絞ることで、書き忘れは追加ではなく fail-closed
  // （ルール表に無い = null = 403）側へ倒れる。
  { methods: ['POST'], re: /^\/inbox\/collected$/, scope: 'inbox:write' },
  // **実体ファイルの中継（TUS）も inbox:write。** POST（作成）/ HEAD・PATCH・DELETE
  // （再開・送信・中断）を tusd へ中継する口。upload:write ではなく inbox:write にするのは、
  // 拡張の収集プリセットから直接叩けるようにするため（upload:write は作品側の別枠）。
  // TUS はメソッドを問わず透過するので `/upload` と同じく `'*'` で受ける
  { methods: '*', re: /^\/inbox\/uploads(\/|$)/, scope: 'inbox:write' },
  // **途中で諦めた束の後始末。** pending の束を消すだけで作品には一切触れないので inbox:write
  {
    methods: ['DELETE'],
    re: new RegExp(`^/inbox/collected/${N}/pending-files$`),
    scope: 'inbox:write'
  },
  // **解決結果だけ money:read。一覧のルールより先に置く**（上から順に試すため）。
  // ここだけ実支払額（purchase.price）を返すので、収集プリセット
  // （inbox:read / inbox:write / master:read）のキーからは読めないままにしておく。
  // 使うのは取り込みダイアログ＝画面だけで、拡張はこの口を叩かない
  { methods: GET, re: new RegExp(`^/inbox/collected/${N}/resolved$`), scope: 'money:read' },
  // **作品ファイル（束）の詳細・1件配信も inbox:read。** 総称の GET ルール（次の行）に
  // 黙って乗らず明示する — resolved と同じく「この口を足したときスコープが何であるか」を
  // 読める形にしておくため（総称任せだと将来ここだけ絞りたくなった時に気付きにくい）
  { methods: GET, re: new RegExp(`^/inbox/collected/${N}/files(/${N})?$`), scope: 'inbox:read' },
  { methods: GET, re: /^\/inbox\/collected(\/|$)/, scope: 'inbox:read' },
  // **支出の一覧は money:read。** 投函の口はここには無い（購入は採録の封筒に入る）。
  // 返すのは実際に支払った額で、/stats/money や /contents/:id/price-records と同じ
  // 「オーナーの個人情報」。拡張は購入を送るだけで読み出しを必要としない
  { methods: GET, re: /^\/inbox\/purchases(\/|$)/, scope: 'money:read' },
  // **定額支援の決済履歴（§16）。** 投函は inbox:write（購入の金額を採録の封筒で受けているのと
  // 同じ扱い）、一覧は money:read（支払った額を返すので、投函するだけの拡張のキーには読ませない）。
  // 口は `/inbox/payments` ちょうど 1 本ずつ（サブパス・他メソッドは null = キーから使えない）
  { methods: ['POST'], re: /^\/inbox\/payments$/, scope: 'inbox:write' },
  { methods: GET, re: /^\/inbox\/payments$/, scope: 'money:read' },
  // **プラン一覧の投函（§18）も inbox:write。** 月額を運ぶが、書くだけで読み出す口は無い。
  // マスタ（SubscriptionPlan）への反映はサーバーが対応表に従って行う（キーに master:write は要らない）
  { methods: ['POST'], re: /^\/inbox\/plans$/, scope: 'inbox:write' },
  // クリエイターを確定して届いたプランをまとめて登録する（§18）。対応表とプランマスタを書くので master:write
  // （`/payments/import` と同じ枠。投函だけのキーでは叩けない）
  { methods: ['POST'], re: /^\/inbox\/plans\/confirm$/, scope: 'master:write' },
  // 取り込みの種類ごとの件数（決済の件数を含む）も money:read。口は ちょうど 1 本
  { methods: GET, re: /^\/inbox\/counts$/, scope: 'money:read' },
  // 届いたプランの画像の配信は money:read（月額を返す画面と一緒に使う。投函するだけのキーには読ませない）。
  // 口は `/inbox/plans/:id/image` ちょうど 1 本（`/inbox/plans` の投函とは別）
  { methods: GET, re: new RegExp(`^/inbox/plans/${N}/image$`), scope: 'money:read' },
  // クリエイターのプロフィール（§20）の投函も inbox:write（書くだけ。反映はサーバーが対応表に従って行う）
  { methods: ['POST'], re: /^\/inbox\/creator-profiles$/, scope: 'inbox:write' },
  // パブリッシャーのプロフィール（§21）の投函も inbox:write（クリエイターのプロフィールと同じ。Publisher は作らない）
  { methods: ['POST'], re: /^\/inbox\/publisher-profiles$/, scope: 'inbox:write' },
  // 届いたプロフィールの比較と画像の配信（画面が使う読み出し。投函の POST とは口もメソッドも別）
  {
    methods: GET,
    re: new RegExp(`^/inbox/creator-profiles/${N}(/(icon|cover))?$`),
    scope: 'inbox:read'
  },
  // 案（畳んだ期間・契約の候補）。決済の額を返すので同じく money:read
  { methods: GET, re: /^\/inbox\/payments\/proposals$/, scope: 'money:read' },
  // クリエイター単位の取り込みの一覧（決済の額を含むので money:read）
  { methods: GET, re: /^\/inbox\/creators$/, scope: 'money:read' },
  // 同じ人かもしれないクリエイターの組。金額を含まないので inbox:read。「別の人」と決めるのはマスタへの判断なので master:write
  { methods: GET, re: /^\/inbox\/creators\/same$/, scope: 'inbox:read' },
  { methods: ['POST'], re: /^\/inbox\/creators\/separate$/, scope: 'master:write' },
  // 届いたパブリッシャーの一覧と受け皿の画像（§21）。金額を含まないので inbox:read
  { methods: GET, re: /^\/inbox\/publishers$/, scope: 'inbox:read' },
  { methods: GET, re: new RegExp(`^/inbox/publisher-profiles/${N}/icon$`), scope: 'inbox:read' },
  // 対応づけの確定（クリエイター・プラン・プロフィールをマスタへ反映する）。プランの確定と同じく master:write
  { methods: ['POST'], re: /^\/inbox\/creators\/confirm$/, scope: 'master:write' },
  // 届いたプラン・プロフィールを受け皿から捨てる口は admin（採録の削除と同じ理由。拡張のキーで空にさせない）
  { methods: ['POST'], re: /^\/inbox\/creators\/delete$/, scope: 'admin' },
  // 案を契約として確定する・「取り込まない」印の付け外し・終了の案の見送りは、契約（マスタ）を書くので master:write。
  // 投函するだけの拡張のキー（inbox:write）では契約を作れない
  { methods: ['POST'], re: /^\/inbox\/payments\/(import|skip|keep-open)$/, scope: 'master:write' },
  // 採録の作者のサイト上の ID → クリエイターの対応を覚える。人がダイアログで確定した作者を対応表（マスタ）へ
  // 書くので master:write（`/payments/import` が支払先の対応を書くのと同じ枠。投函だけのキーでは叩けない）
  { methods: ['POST'], re: /^\/inbox\/payee-creators\/remember$/, scope: 'master:write' },
  // 採録のパブリッシャーのサイト上の ID → Publisher の対応を覚える。人がダイアログで確定した出版社を対応表
  // （マスタ）へ書くので master:write（`/inbox/payee-creators/remember` と同じ枠。投函だけのキーでは叩けない）
  { methods: ['POST'], re: /^\/inbox\/site-publishers\/remember$/, scope: 'master:write' },
  // 採録に出てくる未登録のタグ。一覧と、付ける作品の数（POST だが何も書かない）は金額を含まないので inbox:read
  { methods: GET, re: /^\/inbox\/tags$/, scope: 'inbox:read' },
  { methods: ['POST'], re: /^\/inbox\/tags\/usage$/, scope: 'inbox:read' },
  // 登録・別名・分ける・「出さない」は人の判断でタグのマスタを変え、作品にも付けるので master:write（`/tags/remap` と同じ枠）
  { methods: ['POST'], re: /^\/inbox\/tags\/(register|alias|split|hide)$/, scope: 'master:write' },
  // **紐付けだけ contents:write。** どの作品なのかを決めるのは人の判断で、拡張の
  // キー（inbox:*）で作品の鍵を書き換えられるようにしない。apiScopes.ts の
  // 「実体化は別 API で contents:write 側に寄せる」という宣言どおりの配置
  { methods: WRITE, re: /^\/inbox\/attach$/, scope: 'contents:write' },
  // **採録の一括反映も contents:write。** 計画（plan）は何も書かないが、決めた項目を
  // 作品へ書き込む口（apply）と同じ判断（どの作品のどの欄を上書きするか）を人が下すため、
  // 下見の口も含めて拡張の収集プリセット（inbox:*）では叩けないようにする
  { methods: WRITE, re: /^\/inbox\/apply(\/plan)?$/, scope: 'contents:write' }
];
