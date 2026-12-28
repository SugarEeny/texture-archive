import { z } from 'zod';
import { ARTICLE_BODY_MAX } from '../contentArticle/articleLimits';
import { collectedFilesDeclarationSchema } from './files/collectedFilesSchema';
import {
  INBOX_LIMITS,
  currencyCodeField,
  platformTypeField,
  shortTextField,
  urlField
} from './schemaFields';
import { checkAmountDigits } from './currencyAmount';

/**
 * 「採録の受け皿」へ投函されるボディの zod スキーマ。
 *
 * ブラウザ拡張が商品ページから拾ったメタデータを、封筒（どこで・いつ・どのモジュールが
 * 採録したか）と中身（作品メタデータ）に分けて受け取る。ここが唯一の検証点なので、
 * 全オブジェクトを `.strict()` にし、全ての文字列・配列・オブジェクトに上限を付ける。
 *
 * ## サービス名を書かない
 * このファイル（および texture-archive のコード全体）に具体的なサイト名は現れない。
 * `platform` はただの文字列として受け、Platform マスタの name と後段で突き合わせる。
 * サイト固有の項目は解釈せず `extra` に素通しで持つ。サイトを増やしてもサーバは変わらない。
 *
 * ## 語彙は ExtractedMetadata に揃える
 * `payload` のフィールド名・型は `src/utils/fileMetadata/types.ts` の `ExtractedMetadata`
 * （ファイル埋め込みメタデータ → フォームの中間表現）と同じ語彙にしてある。出所が
 * 「ファイル」か「サイト」かが違うだけで行き先は同じフォームなので、揃えておけば後段の
 * 変換（applyMetadataImport）を共通化できる。
 * **片方だけ増やすと乖離する。payload に項目を足す時は必ず ExtractedMetadata 側も見ること。**
 * （型そのものを import しないのは、`src/` を server の tsconfig に引き込むと DOM lib 前提の
 * 型が混ざり、ビルド成果物にもフロントのファイルが並ぶため）
 *
 * ## 上限を厳しくする理由
 * 受け取るのは外部プロセス（拡張）が作った JSON で、サイト改装でセレクタが外れれば
 * ページ全文が `description` に入るような壊れ方をする。無制限に受けると DB が膨らみ、
 * 壊れたことにも気付けない。上限に当てて 400 で落とせば「壊れた」と分かる。
 */

/**
 * 各項目の上限値。テストからも参照して、値と検証の二重管理を避ける。
 * 拡張側の実装者に渡す契約表でもあるので、意味のある単位ごとに名前を付けている。
 */
export const COLLECTED_LIMITS = {
  // shortText / url は購入の封筒と共有する（schemaFields.ts）
  ...INBOX_LIMITS,
  /** 説明文 */
  description: 4000,
  /** creators / tagNames の要素数 */
  arrayItems: 100,
  /** missing の要素数 */
  missingItems: 50,
  /** extra のキー数 */
  extraKeys: 50,
  /** extra のキー名の長さ */
  extraKeyLength: 64,
  /** extra の値（文字列 / 配列要素）の長さ */
  extraValue: 1000,
  /** extra の配列値の要素数 */
  extraArrayItems: 100,
  /**
   * thumbnail の base64 文字列長。デコード後 1MB（collectedThumbnail.ts の上限）に
   * base64 の膨張分 4/3 とパディングを見込んだ値。実バイト数での判定は保存側が持つので、
   * ここは「明らかに桁が違うボディをスキーマ段で切る」ための粗い関門
   */
  thumbnailBase64: 1_400_000,
  /**
   * クリエイター / パブリッシャーのプロフィール画像の base64 文字列長。デコード後 10MiB
   * （collectedThumbnail.ts の MAX_PROFILE_IMAGE_BYTES）の base64（約 1,398 万字）に余裕を見た値
   */
  profileImageBase64: 14_000_000
} as const;

// ============================================
// 共通のフィールド部品
// ============================================

/**
 * 形が合っていても暦上存在しない日（2026-02-30）は素通しすると保存時に落ちる。
 * 同じ判定が subscriptionContractsDto にもあるが、あちらは非 export の内部関数のため
 * ここでは持たない（共有するなら別ヘルパへ切り出す作業を別途行う）。
 */
function isRealDay(day: string): boolean {
  const d = new Date(`${day}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day;
}

// ============================================
// payload（メタデータ本体）
// ============================================

/**
 * 作者候補。`sourceRole` はサイト上の役割表記（「イラスト」「シナリオ」等）をそのまま持つ。
 * CreatorType への写像は作品形式が決まってから resolveCreatorRoles が導出するので、
 * ここで正規化も翻訳もしない（ExtractedCreator と同じ考え方）。
 */
export const collectedCreatorSchema = z
  .object({
    name: shortTextField('creators[].name'),
    sourceRole: shortTextField('creators[].sourceRole')
  })
  .strict();

/**
 * サイト固有の項目。texture-archive はキーの意味を知らないまま持ち回るので、
 * 値は「文字列 / 数値 / 文字列配列」の3形だけに限る。
 *
 * 任意の JSON を許すと、表示側が入れ子や真偽値まで面倒を見ることになり、素通しの利点が
 * 消える。真偽値を落としているのは、意味を持たせたければ文字列で送れば足りるため。
 */
const extraValueSchema = z.union(
  [
    z.string().max(COLLECTED_LIMITS.extraValue),
    z.number(),
    z.array(z.string().max(COLLECTED_LIMITS.extraValue)).max(COLLECTED_LIMITS.extraArrayItems)
  ],
  { message: 'extra の値は文字列 / 数値 / 文字列配列のいずれかで指定してください' }
);

const extraField = z
  .record(z.string().min(1).max(COLLECTED_LIMITS.extraKeyLength), extraValueSchema, {
    message: 'extra はキーと値のオブジェクトで指定してください'
  })
  .refine((v) => Object.keys(v).length <= COLLECTED_LIMITS.extraKeys, {
    message: `extra のキーは${COLLECTED_LIMITS.extraKeys}個以内で指定してください`
  });

/**
 * メタデータ本体。**`.strict()` にして未知キーを弾く。**
 *
 * サイト固有の項目は `extra` に入れる約束なので、payload 直下に知らないキーが来るのは
 * 拡張側の置き場所の間違い。既定の strip で黙って捨てると、拡張は「送れた」と思ったまま
 * 値だけが消え、しかも採録の失敗として `missing` にも載らない（＝誰も気付けない）。
 * 400 で落として置き場所を直させる方が、拡張と受け皿の齟齬を早く見つけられる。
 */
export const collectedPayloadSchema = z
  .object({
    title: shortTextField('title').optional(),
    altTitle: shortTextField('altTitle').optional(),
    /** 作品全体の代表者（サークル / 作者）。publisher とは別物なので混ぜない */
    primaryCreator: shortTextField('primaryCreator').optional(),
    /**
     * primaryCreator のサイト上の ID。決済の `payee.externalId` / プラン一覧の `creator.externalId` と
     * 同じ ID。名前は改名で変わるので、覚えた対応表（CollectedPayeeCreator）を引く鍵にする
     */
    primaryCreatorExternalId: shortTextField('primaryCreatorExternalId').optional(),
    /**
     * publisher（サークル）のサイト上の ID。パブリッシャーのプロフィール（§21）の `publisher.externalId` と
     * 同じ ID。名前は改名・同名別団体で外れるので、覚えた対応表（CollectedSitePublisher）を引く鍵にする
     */
    publisherExternalId: shortTextField('publisherExternalId').optional(),
    creators: z
      .array(collectedCreatorSchema)
      .max(COLLECTED_LIMITS.arrayItems, {
        message: `creators は${COLLECTED_LIMITS.arrayItems}件以内で指定してください`
      })
      .default([]),
    tagNames: z
      .array(shortTextField('tagNames[]'))
      .max(COLLECTED_LIMITS.arrayItems, {
        message: `tagNames は${COLLECTED_LIMITS.arrayItems}件以内で指定してください`
      })
      .default([]),
    publisher: shortTextField('publisher').optional(),
    seriesName: shortTextField('seriesName').optional(),
    /** 分冊で 1.5 巻がありうるため整数に縛らない（Content.volNumber も Float） */
    volNumber: z
      .number({ message: 'volNumber は数値で指定してください' })
      .min(0, { message: 'volNumber は0以上で指定してください' })
      .optional(),
    /** `YYYY-MM-DD`。年しか取れなければ拡張側で 01-01 に丸めてから送る */
    releaseDate: z
      .string({ message: 'releaseDate は文字列で指定してください' })
      .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'releaseDate は YYYY-MM-DD で指定してください' })
      .refine(isRealDay, { message: 'releaseDate に存在しない日付が指定されています' })
      .optional(),
    /**
     * 世に出た日時（投稿・公開の瞬間）。**オフセットと秒は必須**（collectedAt と同じ形）で、サイトがタイムゾーンを書かないときは
     * 拡張がサイトの地域を確かめて付ける（推定しない）。時刻の分からないサイトは省く（00:00 で埋めない）。
     * 書かれたまま保ち、UTC へ直すのは作品へ書く時（releaseDate が無いときの日付はこのオフセットで決める）。
     * 日付の正は releaseDate（server/helpers/releaseDateTime.ts の collectedReleaseDateTime）
     */
    releasedAt: z.iso
      .datetime({
        offset: true,
        message: 'releasedAt は ISO 8601 の日時（タイムゾーン付き）で指定してください'
      })
      .optional(),
    /** 商品ページの価格。主単位（5.00 ドルなら 5） */
    price: z
      .number({ message: 'price は数値で指定してください' })
      .min(0, { message: 'price は0以上で指定してください' })
      .optional(),
    /**
     * ISO 4217 の3文字コードのみ。記号（¥）や通貨名を通すと PriceRecord.currency と
     * 突き合わせられないので、拡張側でコードへ写像させる。小文字は大文字へ寄せる。
     */
    currency: currencyCodeField('currency').optional(),
    description: z
      .string({ message: 'description は文字列で指定してください' })
      .trim()
      .max(COLLECTED_LIMITS.description, {
        message: `description は${COLLECTED_LIMITS.description}文字以内で指定してください`
      })
      .transform((v) => v.normalize('NFC'))
      .optional(),
    thumbnailUrl: urlField('thumbnailUrl').optional(),
    /**
     * 記事本文（Markdown）。description と違い**前後の空白を落とさない**（Markdown の
     * 字下げ・末尾の改行に意味があるため）。空白だけは記事として成立しないので弾く。
     * 上限は記事 API と同じ ARTICLE_BODY_MAX を共有する。NFC 正規化は記事 API の
     * `bodyField`（routes/contents/articleBodySchema.ts）と同じ規則だが、helpers から routes を
     * import する向きにはできないので、ここに同じ規則を持つ（変える時は両方）。
     */
    articleBody: z
      .string({ message: 'articleBody は文字列で指定してください' })
      .max(ARTICLE_BODY_MAX, {
        message: `articleBody は${ARTICLE_BODY_MAX.toLocaleString('en-US')}文字以内で指定してください`
      })
      .refine((v) => v.trim().length > 0, { message: 'articleBody は空にできません' })
      .transform((v) => v.normalize('NFC'))
      .optional(),
    /**
     * レーティング表記（例: 「全年齢」「R18」）。**サイトの表記のまま**受ける。
     * MaturityRating への解決（正規化・翻訳）はしない — 表記はサイトごとに揺れており、
     * どの表記をどのマスタへ寄せるかは対応表（SiteTermAlias, kind='ageRating'）が持つ。
     * 現状の拡張実装は `payload.extra.ageRating` に入れて送ってくる（実データ例:
     * `{"ageRating":"全年齢",...}`）が、ここへの自動移行はしない（拡張側の送り先を
     * 直してもらう依頼を別途出す。extra はそのまま残るので二重に載っても実害は無い）
     */
    ageRating: shortTextField('ageRating').optional(),
    /**
     * 作品形式表記（例: 「ボイス・ASMR」「漫画」）。ageRating と同じくサイトの表記のまま
     * 受け、ContentType への解決は対応表（SiteTermAlias, kind='workFormat'）に委ねる。
     * こちらも現状は `payload.extra.workFormat` 送り（自動移行なし）
     */
    workFormat: shortTextField('workFormat').optional(),
    /**
     * 閲覧に必要な支援額（定期購読の作品が「月 N 円以上のプランで読める」と示す額）。
     * 取り込みは、この額を満たす一番安いプランを既定に入れる（`pickPlanForRequiredFee`）。
     * 現状の拡張実装は `payload.extra.feeRequired` 送りだったが、サーバは extra を解釈しない
     * 約束なので項目に上げた（自動移行なし）。通貨は price と同じく ISO 4217 のコードのみ。
     * 額は主単位（5.00 ドルなら 5）。小数は通貨の桁数まで（JPY は整数、USD は 2 桁）
     */
    requiredFee: z
      .object({
        amount: z
          .number({ message: 'requiredFee.amount は数値で指定してください' })
          .min(0, { message: 'requiredFee.amount は0以上で指定してください' }),
        currency: currencyCodeField('requiredFee.currency')
      })
      .strict()
      .superRefine((f, ctx) =>
        checkAmountDigits(ctx, 'requiredFee.amount', f.amount, f.currency, ['amount'])
      )
      .optional(),
    extra: extraField.optional()
  })
  .strict();

// ============================================
// 封筒（トップレベル）
// ============================================

/**
 * 買った事実。**商品ページの姿とは別の材料**なので、封筒の中でも独立した塊にしてある。
 *
 * ## payload.price と混ぜない
 * `payload.price` は**商品ページに表示されていた価格**（セール中ならセール価格）で、
 * こちらは**実際に支払った額**。元値 1,320 の作品を 1,188 で買う、が普通に起きるので、
 * 同じ項目に入れると支出も割引率も壊れる。
 *
 * ## 3項目とも必須（購入を送るなら）
 * 購入履歴ページの1行から拡張が確実に取れるのは日時・金額・通貨の3つで、揃わない購入は
 * 「壊れている」ではなく「送るべきでない」。`missing` のような欠損の語彙を持たせず、
 * 揃わなければ 400 で DB まで到達させない。買っていない商品では `purchase` ごと省く。
 *
 * ## 上書きは無条件で後勝ち（saveCollected）
 * 商品ページの姿には鮮度・壊れの判定があるが、購入にはどちらも当てない。購入日は過去の
 * 日付で、履歴を全ページ取り込めば古い購入が後から届くのが正常だから。
 */
export const collectedPurchaseSchema = z
  .object({
    /**
     * 買った時点。**オフセット付きの日時**（`Z` か `+09:00`）か、**時刻の分からない購入は `YYYY-MM-DD`**。
     * 購入履歴はローカル時刻で表示されるので、オフセットを付けるのは拡張の責務。無しを許すと
     * サーバの地域依存になり、同じ購入が端末ごとに別の時刻で入る（collectedAt と同じ理由）。
     * 日付だけは時刻不明として受ける（購入履歴に時刻を出さないサイトに 0 時を作らせない。§23）
     */
    purchasedAt: z.union(
      [
        z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .refine(isRealDay),
        z.iso.datetime({ offset: true })
      ],
      {
        message:
          'purchase.purchasedAt は YYYY-MM-DD か ISO 8601 の日時（タイムゾーン付き）で指定してください'
      }
    ),
    /**
     * 実際に支払った額（主単位）。**商品ページの表示価格ではない。**
     * 0 を許すのは無料配布・ポイント全額充当が実在するため
     */
    price: z
      .number({ message: 'purchase.price は数値で指定してください' })
      .min(0, { message: 'purchase.price は0以上で指定してください' }),
    /**
     * 決済通貨。ISO 4217 の3文字コードのみ（記号 `¥` は不可）。小文字は大文字へ寄せる。
     * **省略可にしない** —— 既定 JPY で埋めると「取れなかった」と「本当に JPY」が
     * 区別できなくなる
     */
    currency: currencyCodeField('purchase.currency')
  })
  .strict();

/**
 * 投函ボディ。
 *
 * こちらも `.strict()`。将来の拡張が増やした項目で 400 になる代償はあるが、受け皿が
 * 黙って捨てるより「サーバが古い」と即分かる方が良い。サイト固有の項目を足したいだけなら
 * `payload.extra` があるので、封筒を増やすのはプロトコル変更の時だけ。
 */
export const collectedEnvelopeSchema = z
  .object({
    /** Platform マスタの name と突き合わせる。ここに実サービス名を持つのは拡張側の設定だけ */
    platform: shortTextField('platform'),
    platformType: platformTypeField(),
    /** サイトが発行する商品 ID。platform との組で「同じ作品か」を判定する鍵になる */
    externalId: shortTextField('externalId'),
    url: urlField('url'),
    /**
     * サイトモジュールのバージョン。サイト改装で採録が壊れた時に「どのバージョンから
     * 取れなくなったか」を切り分けるため、成功・失敗どちらの投函にも必ず載せる。
     */
    moduleVersion: z
      .number({ message: 'moduleVersion は数値で指定してください' })
      .int({ message: 'moduleVersion は整数で指定してください' })
      .min(0, { message: 'moduleVersion は0以上で指定してください' }),
    /**
     * 拡張側で採録した時刻。オフセット付き（`Z` または `+09:00`）のみ許す。
     * オフセットが無いと解釈がサーバの地域依存になり、採録の前後関係が狂う。
     *
     * Date へは変換せず文字列のまま返す。受け皿は封筒を丸ごと保管して再処理できることを
     * 優先しており、往復で表現が変わらない方が扱いやすい（DB へ書く時に呼び出し側が変換する）。
     */
    collectedAt: z.iso.datetime({
      offset: true,
      message: 'collectedAt は ISO 8601 の日時（タイムゾーン付き）で指定してください'
    }),
    /**
     * required と宣言したのに取れなかった項目名。空でなければ「失敗した採録」として扱う。
     * payload のキー名に限定しないのは、サイト固有の必須項目（extra 行き）も載りうるため。
     */
    missing: z
      .array(shortTextField('missing[]'))
      .max(COLLECTED_LIMITS.missingItems, {
        message: `missing は${COLLECTED_LIMITS.missingItems}件以内で指定してください`
      })
      .default([]),
    payload: collectedPayloadSchema,
    /**
     * 商品ページのサムネイル画像を base64 で1枚。`data:image/png;base64,` の頭は付いていてもよい。
     *
     * URL（`payload.thumbnailUrl`）ではなく実体を運ばせるのは、商品ページの画像が Referer や
     * Cookie 前提で配信されることがあり、サーバから取りに行っても取れないため。
     * 「そのページを開いている拡張」からしか確実に取れない。
     *
     * ここでは形式もサイズも見ない（base64 の妥当性・マジックバイト・上限は
     * `collectedThumbnail.ts` が保存直前に判定する）。長さの上限だけ置いて、
     * 明らかに大きすぎるボディをスキーマ段で切る。
     */
    thumbnail: z
      .string({ message: 'thumbnail は base64 文字列で指定してください' })
      .max(COLLECTED_LIMITS.thumbnailBase64, {
        message: 'thumbnail が大きすぎます'
      })
      .optional(),
    purchase: collectedPurchaseSchema.optional(),
    /**
     * 作品の実体ファイル（画像 / 本文 / 音声 / 動画 / その他）の宣言。任意。
     * 1 つのオブジェクト、または kind ごとの配列（1〜5 件・kind の重複不可）
     * （実体を持たない採録も引き続き許す）。実ファイルは運ばず、`bytes` / `sha256` の
     * 配列だけを送る。実体は後段（tusd 経由の別口。未実装）で1ファイルずつ届く。
     * 検証規則・kind ごとの上限は `./files/collectedFilesSchema.ts` を参照
     */
    files: collectedFilesDeclarationSchema.optional()
  })
  .strict();

// ============================================
// 型
// ============================================

export type CollectedCreator = z.infer<typeof collectedCreatorSchema>;
export type CollectedPayload = z.infer<typeof collectedPayloadSchema>;
export type CollectedPurchaseInput = z.infer<typeof collectedPurchaseSchema>;
export type CollectedEnvelope = z.infer<typeof collectedEnvelopeSchema>;
