import { z } from 'zod';
import { DWELL_BUCKET_COUNT, DEFAULT_READ_THRESHOLD_INDEX } from '../stats/dwellBuckets';
import { JST_OFFSET_MINUTES } from '../stats/dayBoundary';
import { imageImportSettingsSchema, createDefaultImageImportSettings } from './imageImportSchema';

export const viewerDirectionSchema = z.enum(['rtl', 'ltr', 'ttb']);
export const viewerLayoutSchema = z.enum(['single', 'spread']);
export const viewerPageModeSchema = z.enum(['paged', 'scroll']);
export const viewerSurfaceKeySchema = z.enum(['pc', 'sp']);
/** 綴じ方向の優先: user = ユーザー設定（既定）/ content = 作品の設定（DB > cbz の ComicInfo） */
export const viewerDirectionSourceSchema = z.enum(['user', 'content']);

export const viewerSurfaceSchema = z
  .object({
    direction: viewerDirectionSchema,
    layout: viewerLayoutSchema,
    imageGap: z.number().int().min(0).max(64).default(0),
    pageMode: viewerPageModeSchema.default('paged'),
    // .default() にせず optional のまま。default にすると出力型で必須になり、テストや既定値の
    // surface リテラル（20 ファイル超）を全部書き換えることになる。省略 = 'user' の解釈は
    // 読む側（作品を開いた時の方向決定）1 か所に閉じる
    directionSource: viewerDirectionSourceSchema.optional()
  })
  .strict();

const viewerContentTypeSchema = z
  .object({
    pc: viewerSurfaceSchema,
    sp: viewerSurfaceSchema
  })
  .strict();

/** 本文の上下に常時表示する情報帯の6枠（上下 × 左/中央/右）に割り当てられる項目 */
export const documentInfoItemSchema = z.enum(['none', 'clock', 'page', 'title', 'chapter']);

/** 進捗の見せ方（ページ数 or 進捗率）。ページ送り / 連続スクロールのどちらでも効く */
export const documentProgressDisplaySchema = z.enum(['percent', 'page']);

// 文章（novel）ビューアーの表示設定。txt/epub 本文のレンダリングに使う
export const textViewerSurfaceSchema = z
  .object({
    writingMode: z.enum(['horizontal', 'vertical']).default('horizontal'),
    fontFamily: z.enum(['mincho', 'gothic']).default('mincho'),
    fontSize: z.number().int().min(12).max(32).default(17),
    lineHeight: z.number().min(1.2).max(2.6).default(1.8),
    pageMargin: z.number().int().min(0).max(64).default(24),
    theme: z.enum(['light', 'dark', 'sepia']).default('light'),
    ruby: z.boolean().default(true),
    // ページ送り方式（1画面ずつめくる / 連続スクロール）と、進捗の見せ方（ページ数 / 進捗率）。
    // progressDisplay はどちらのページ送り方式でも効く（既定はページ数）
    pageMode: viewerPageModeSchema.default('paged'),
    progressDisplay: documentProgressDisplaySchema.default('page'),
    // 本文レイアウト（単ページ / 見開き）。画像ビューアの viewerLayoutSchema と同一 enum。
    // **保存値は「意図」であり見た目そのものではない**: 見開きは大きな横長画面かつページ送り方式の
    // ときだけ成立し（spreadGeometry.canUseSpread）、条件を外れると単ページで描画されるが値は書き戻さない。
    // 既定を single にするのは既存ユーザーの見た目を変えないため。spreadDivider はノドの区切り線
    layout: viewerLayoutSchema.default('single'),
    spreadDivider: z.boolean().default(true),
    // 情報帯の6枠（上下 × 左/中央/右）。既定は 上中央=章 / 左下=ページ / 右下=時計。
    // 新キーの補完は .default() で足りるが、v6 で保存済みの旧既定（4隅）は残ってしまうため
    // migrateV6toV7 で6枠ごと新既定へ揃える
    infoTopLeft: documentInfoItemSchema.default('none'),
    infoTopCenter: documentInfoItemSchema.default('chapter'),
    infoTopRight: documentInfoItemSchema.default('none'),
    infoBottomLeft: documentInfoItemSchema.default('page'),
    infoBottomCenter: documentInfoItemSchema.default('none'),
    infoBottomRight: documentInfoItemSchema.default('clock')
  })
  .strict();

export type TextViewerSurfaceSettings = z.infer<typeof textViewerSurfaceSchema>;
export type DocumentInfoItem = z.infer<typeof documentInfoItemSchema>;
export type DocumentProgressDisplay = z.infer<typeof documentProgressDisplaySchema>;

/** text サーフェスの出荷時デフォルト（defaults.ts / migrations.ts からも参照） */
export const defaultTextViewerSurface: TextViewerSurfaceSettings = {
  writingMode: 'horizontal',
  fontFamily: 'mincho',
  fontSize: 17,
  lineHeight: 1.8,
  pageMargin: 24,
  theme: 'light',
  ruby: true,
  pageMode: 'paged',
  progressDisplay: 'page',
  layout: 'single',
  spreadDivider: true,
  infoTopLeft: 'none',
  infoTopCenter: 'chapter',
  infoTopRight: 'none',
  infoBottomLeft: 'page',
  infoBottomCenter: 'none',
  infoBottomRight: 'clock'
};

/** 情報帯の6枠だけを取り出した既定値（migrateV6toV7 が上書きに使う） */
export const defaultDocumentInfoSlots = {
  infoTopLeft: defaultTextViewerSurface.infoTopLeft,
  infoTopCenter: defaultTextViewerSurface.infoTopCenter,
  infoTopRight: defaultTextViewerSurface.infoTopRight,
  infoBottomLeft: defaultTextViewerSurface.infoBottomLeft,
  infoBottomCenter: defaultTextViewerSurface.infoBottomCenter,
  infoBottomRight: defaultTextViewerSurface.infoBottomRight
};

const textViewerContentTypeSchema = z
  .object({
    pc: textViewerSurfaceSchema,
    sp: textViewerSurfaceSchema
  })
  .strict();

/** 画像を拡大して描くときの補間。auto = ブラウザ既定（滑らか）/ pixelated = 補間しない（ドット絵向け）*/
export const imageInterpolationSchema = z.enum(['auto', 'pixelated']);

/**
 * タグ単位の補間の上書き。
 *
 * `tagTitle` は**表示用のスナップショット**で、一致判定に使うのは `tagId` だけ。
 * タグの改名・統合・削除には追従しない（設定を読むたびに tags テーブルを引かないため。
 * カスタムビューが絞り込みを ID のまま持つのと同じ判断）。引けなかった ID の見せ方は
 * 設定画面が持つ（`MissingFilterChips` と同じく「黙って消さない」）。
 *
 * 同じ `tagId` の重複はスキーマでは弾かない。配列順で先勝ちなので重複しても無害で、
 * `.refine` を足すと後からの並べ替え・編集操作を縛るため。UI 側で追加時に防ぐ。
 */
export const imageInterpolationRuleSchema = z
  .object({
    tagId: z.number().int().positive(),
    tagTitle: z.string().min(1).max(100),
    interpolation: imageInterpolationSchema
  })
  .strict();

/**
 * 画像系ビューア（manga/cg/image）に共通で効く設定。
 *
 * **pc/sp では分けない**: 補間は画面サイズでなく作品の性質（ドット絵かどうか）で決まるため、
 * サーフェス別に持つと同じ作品を PC とスマホで設定し直すことになる。
 *
 * `interpolationRules` は**配列順が優先順位**（上から評価し、最初に一致した1本だけが効く）。
 * 上限 50 は壊れた PUT で設定画面が死ぬのを防ぐための歯止め。
 *
 * `fitUpscale` は全体表示で**原寸より大きく引き伸ばすか**。既定 false は
 * 「CSS px 等倍が上限」で、従来の見た目と一致する。物理ピクセル等倍で見たい場合は
 * ビューア側の dot（原寸大）モードを使う。
 */
export const viewerImageCommonSchema = z
  .object({
    interpolation: imageInterpolationSchema.default('auto'),
    interpolationRules: z.array(imageInterpolationRuleSchema).max(50).default([]),
    fitUpscale: z.boolean().default(false)
  })
  .strict();

export type ImageInterpolation = z.infer<typeof imageInterpolationSchema>;
export type ImageInterpolationRule = z.infer<typeof imageInterpolationRuleSchema>;
export type ViewerImageCommonSettings = z.infer<typeof viewerImageCommonSchema>;

/** 画像共通設定の出荷時デフォルト（defaults.ts / フロントのフォールバックから参照）*/
export const defaultViewerImageCommon: ViewerImageCommonSettings = {
  interpolation: 'auto',
  interpolationRules: [],
  fitUpscale: false
};

export const viewerSettingsSchema = z
  .object({
    manga: viewerContentTypeSchema,
    cg: viewerContentTypeSchema,
    image: viewerContentTypeSchema,
    // .default() 必須: v5 世代クライアントの text 無し PUT を通すため
    text: textViewerContentTypeSchema.default(() => ({
      pc: { ...defaultTextViewerSurface },
      sp: { ...defaultTextViewerSurface }
    })),
    // .default() 必須: imageCommon を知らない世代のクライアントの PUT を通すため
    // （無いと .strict() ではなく必須キー欠損で parse に失敗し、ビューア設定全体が既定へ戻る）。
    // 配列は毎回作り直す（静的オブジェクトを共有するとパース結果同士が同じ配列を指し、
    // 片方への破壊的変更がもう片方を汚染する）
    imageCommon: viewerImageCommonSchema.default(() => ({
      interpolation: defaultViewerImageCommon.interpolation,
      interpolationRules: [],
      fitUpscale: defaultViewerImageCommon.fitUpscale
    }))
  })
  .strict();

/** タイル表示（1:1 サムネイルを敷き詰める表示形式）専用の設定。
 *
 * サイズ（mode/columns/width）はカード表示と独立に持つ。1:1 タイルはカードより密に
 * 並べたいのが自然で、共有すると表示形式を切り替えるたび互いの列数を壊すため
 * （上限もカードの columns 1-10 / width 120-800px よりタイル向けに広い columns 1-16 / width 80-400px）。
 * gapPx はカード表示の固定 16px と違いユーザーが数値で決める。
 */
export const contentsViewTileSchema = z
  .object({
    mode: z.enum(['columns', 'width']).default('columns'),
    columns: z
      .object({
        sp: z.number().int().min(1).max(16).default(3),
        tb: z.number().int().min(1).max(16).default(4),
        pc: z.number().int().min(1).max(16).default(6)
      })
      .strict()
      .default({ sp: 3, tb: 4, pc: 6 }),
    width: z
      .object({
        basis: z.enum(['min', 'max']).default('min'),
        px: z.number().int().min(80).max(400).default(160)
      })
      .strict()
      .default({ basis: 'min', px: 160 }),
    /** タイル間の余白（px） */
    gapPx: z.number().int().min(0).max(32).default(8),
    radius: z.enum(['none', 'sm', 'md', 'lg']).default('md'),
    /** サムネイル外側左下にタイトルを表示するか */
    showTitle: z.boolean().default(true),
    /** サムネイル内側左上にバッジ（種別/maturity）を表示するか */
    showBadge: z.boolean().default(true)
  })
  .strict();

export type ContentsViewTileSettings = z.infer<typeof contentsViewTileSchema>;

/** タイル表示の出荷時デフォルト（defaultContentsView.tile と同値） */
export const defaultContentsViewTile: ContentsViewTileSettings = {
  mode: 'columns',
  columns: { sp: 3, tb: 4, pc: 6 },
  width: { basis: 'min', px: 160 },
  gapPx: 8,
  radius: 'md',
  showTitle: true,
  showBadge: true
};

/** 作品一覧の表示設定。列数指定と幅指定は mode で排他に切り替える。
 *
 * - viewMode: 表示形式（カード / リスト / コンパクト / タイル）。list / compact は列数・幅の設定を持たない
 * - columns: ビューポート幅のティア（sp <640 / tb 640-1023 / pc >=1024）ごとの列数。判定は CSS 側
 * - width:   カード1枚の最小幅 or 最大幅。列数は実効幅の実測から算出するためティアを持たない
 * - thumbnailFit: サムネイル画像の収め方（切り抜き / 全体表示）。表示形式に依らず全モード共通
 * - thumbnailPosition: 切り抜き（cover）のときに残す位置。上 = 縦に長い画像は上の部分を残す。全モード共通
 * - tile: タイル表示専用の設定（サイズ・余白・角丸・タイトル/バッジ表示）。詳細は contentsViewTileSchema
 *
 * 端末ごとの上書き（localStorage `ta:contents:view`）も同じ形を保持し、丸ごと差し替える。
 * 内側にも .default() を置くのは、片方のモードのキーだけを送る PUT を通すため。
 *
 * 注意: 2026-08 の設計変更で /contents は表示設定を端末ローカルへ即時保存する方式になり、
 * この appSettings.contentsView（サーバー側の値）はもう GET/PUT されない。削除はせず温存
 * している（将来のカスタム一覧ページ用のプリセット機能で使う想定。server/routes/settings/
 * contentsView.ts 参照）
 */
export const contentsViewSchema = z
  .object({
    viewMode: z.enum(['card', 'list', 'compact', 'tile']).default('card'),
    mode: z.enum(['columns', 'width']).default('columns'),
    columns: z
      .object({
        sp: z.number().int().min(1).max(10).default(1),
        tb: z.number().int().min(1).max(10).default(2),
        pc: z.number().int().min(1).max(10).default(3)
      })
      .strict()
      .default({ sp: 1, tb: 2, pc: 3 }),
    width: z
      .object({
        basis: z.enum(['min', 'max']).default('min'),
        px: z.number().int().min(120).max(800).default(280)
      })
      .strict()
      .default({ basis: 'min', px: 280 }),
    thumbnailFit: z.enum(['cover', 'contain']).default('cover'),
    thumbnailPosition: z.enum(['center', 'top']).default('center'),
    // .default() 必須: v12 世代クライアントの tile 無し PUT を通すため
    tile: contentsViewTileSchema.default(() => ({ ...defaultContentsViewTile }))
  })
  .strict();

export type ContentsViewSettings = z.infer<typeof contentsViewSchema>;

/** 作品一覧表示の出荷時デフォルト（defaults.ts / フロントのフォールバックからも参照） */
export const defaultContentsView: ContentsViewSettings = {
  viewMode: 'card',
  mode: 'columns',
  columns: { sp: 1, tb: 2, pc: 3 },
  width: { basis: 'min', px: 280 },
  thumbnailFit: 'cover',
  thumbnailPosition: 'center',
  tile: { ...defaultContentsViewTile }
};

export const completionListRelationSchema = z.enum(['variants', 'series', 'creator', 'publisher']);

export const videoOutputCodecSchema = z.enum(['h264', 'hevc', 'av1']);

// 動画の出力コーデック優先。HW 依存のためサーバ保存（既定画質は端末依存で localStorage）
export const videoSettingsSchema = z
  .object({
    preferredCodec: videoOutputCodecSchema.default('h264')
  })
  .strict();

/** 滞在バケット index の値域。バケット数は dwellBuckets.ts が唯一の出所 */
const dwellBucketIndexSchema = z
  .number()
  .int()
  .min(0)
  .max(DWELL_BUCKET_COUNT - 1);

/** アイドル上限の値域（ミリ秒）。下限はハートビート間隔（30秒）、上限は 1 時間 */
const idleLimitMsSchema = z.number().int().min(30_000).max(3_600_000);

/** 種別ごとの読了閾値の既定値。値そのものは dwellBuckets.ts と共有する（二重定義で drift させない） */
const DEFAULT_READ_THRESHOLDS = {
  manga: DEFAULT_READ_THRESHOLD_INDEX['manga'],
  cg: DEFAULT_READ_THRESHOLD_INDEX['cg'],
  image: DEFAULT_READ_THRESHOLD_INDEX['image'],
  novel: DEFAULT_READ_THRESHOLD_INDEX['novel']
};

/** 種別ごとのアイドル上限の既定値（ミリ秒）。
 *
 * ページ系は「1ページで5分止まっていたら離席」、小説は1ページの文字数が多いので倍。
 * video/audio/voice は再生状態が一次情報源で、ここはハートビート断の保険なので長めに取る。 */
const DEFAULT_IDLE_LIMIT_MS = {
  manga: 300_000,
  cg: 300_000,
  image: 300_000,
  novel: 600_000,
  video: 900_000,
  audio: 900_000,
  voice: 900_000
} as const;

/** 放置サブスクの判定日数の既定（約3ヶ月。月額なら3回払って何も増えていない状態） */
const DEFAULT_SUBSCRIPTION_IDLE_DAYS = 90;

/**
 * 統計の集計の「意味」を決めるサーバー全体の設定。
 *
 * 個人ごとに変えられると同じ ViewSession が人によって別の日・別の読了判定になり、
 * scope=all の集計が合算できなくなるため、**全体設定**に置く（記録するか否かの
 * ON/OFF だけがユーザー個人の設定 = UserSetting テーブル）。
 *
 * 記録側は日を確定させず生の時刻を残すので、ここを後から変えると過去分に遡って効く。
 */
export const statsSettingsSchema = z
  .object({
    /** 日の変わり目（ローカル時刻の時）。
     *
     * **整数時のみ**。集計は毎正時の時間バケット（TransferHourly / strftime）を畳んで
     * 日を作るので、04:30 のような半端な境界は表現できない。UI のセレクトだけでなく
     * ここでも強制し、API 直叩きで壊れた値が入らないようにする。 */
    dayBoundaryHour: z.number().int().min(0).max(23).default(4),
    /** 集計に使うローカル時刻の UTC オフセット（分）。JST = 540。
     *
     * プロセスの TZ には依存させない（本番 Docker は UTC・開発機は JST で丸1日ずれるため）。
     * 範囲は実在するオフセット（UTC-12:00 〜 UTC+14:00）に合わせる。 */
    tzOffsetMinutes: z.number().int().min(-720).max(840).default(540),
    /** 種別ごとの読了閾値（滞在バケット index。この index 以上の滞在を「読んだ」と見なす）。
     *
     * ページ / 文字を数える種別だけが対象。video/audio/voice は滞在バケットを使わない
     * （消費量が時間そのものなので dwellBuckets に入らない）。 */
    readThresholdIndex: z
      .object({
        manga: dwellBucketIndexSchema.default(DEFAULT_READ_THRESHOLDS.manga),
        cg: dwellBucketIndexSchema.default(DEFAULT_READ_THRESHOLDS.cg),
        image: dwellBucketIndexSchema.default(DEFAULT_READ_THRESHOLDS.image),
        novel: dwellBucketIndexSchema.default(DEFAULT_READ_THRESHOLDS.novel)
      })
      .strict()
      .default(() => ({ ...DEFAULT_READ_THRESHOLDS })),
    /** 種別ごとのアイドル上限（ミリ秒）。無操作がこれを超えた分は閲覧時間に数えない。
     *
     * 下限をハートビート間隔（30秒）に合わせるのは、それより短いと通常の閲覧まで
     * 打ち切られるため。video/audio/voice は再生状態が一次情報源なので、この値は
     * クライアントが final を送れずに落ちた場合の切り詰め上限として効く。 */
    idleLimitMs: z
      .object({
        manga: idleLimitMsSchema.default(DEFAULT_IDLE_LIMIT_MS.manga),
        cg: idleLimitMsSchema.default(DEFAULT_IDLE_LIMIT_MS.cg),
        image: idleLimitMsSchema.default(DEFAULT_IDLE_LIMIT_MS.image),
        novel: idleLimitMsSchema.default(DEFAULT_IDLE_LIMIT_MS.novel),
        video: idleLimitMsSchema.default(DEFAULT_IDLE_LIMIT_MS.video),
        audio: idleLimitMsSchema.default(DEFAULT_IDLE_LIMIT_MS.audio),
        voice: idleLimitMsSchema.default(DEFAULT_IDLE_LIMIT_MS.voice)
      })
      .strict()
      .default(() => ({ ...DEFAULT_IDLE_LIMIT_MS })),
    /** 放置サブスクの判定日数。
     *
     * 支払いは続いているのに、この日数のあいだ新規取得も閲覧も無い契約を
     * 「見直し候補」として統計に出す。0 日だと全契約が常に放置扱いになるため下限は 1、
     * 上限は 10 年（それ以上は検知が事実上働かない）。 */
    subscriptionIdleDays: z.number().int().min(1).max(3650).default(DEFAULT_SUBSCRIPTION_IDLE_DAYS)
  })
  .strict();

export type StatsSettings = z.infer<typeof statsSettingsSchema>;

/** 統計設定の出荷時デフォルト（defaults.ts / テストからも参照） */
export const defaultStatsSettings: StatsSettings = {
  dayBoundaryHour: 4,
  tzOffsetMinutes: JST_OFFSET_MINUTES,
  readThresholdIndex: { ...DEFAULT_READ_THRESHOLDS },
  idleLimitMs: { ...DEFAULT_IDLE_LIMIT_MS },
  subscriptionIdleDays: DEFAULT_SUBSCRIPTION_IDLE_DAYS
};

export const completionListSchema = z
  .object({
    id: z.string(),
    name: z.string().min(1),
    relation: completionListRelationSchema,
    enabled: z.boolean().default(true),
    hideIfEmpty: z.boolean().default(true),
    // 現在読んでいる作品の platformType がこのいずれかのときだけ表示。空配列 = 常に表示
    showWhen: z.array(z.enum(['purchase', 'subscription', 'social_media'])).default([]),
    limit: z.number().int().min(1).max(60).default(20)
  })
  .strict();

/** 作品一覧のカスタムビュー（絞り込み・並び替え・表示設定に名前を付けて保存したもの）。
 *
 * query は絞り込みと並び替えを **URL クエリ文字列そのまま**で持つ（`ct=manga&sort=rating:desc`）。
 * 17 個のフィルタキーをここで再定義すると、フィルタ項目が増えるたびにサーバーも直すことになるため。
 * 書き込み側（フロント）が `FILTER_PARAM_KEYS` + `sort` にホワイトリストしてから送る決まりで、
 * 壊れた値への耐性は URL 直打ちと同じ（フロントの parseFilterFromParams が不正値を捨てる）。
 *
 * 表示設定だけは構造が要るので contentsViewSchema をそのままネストする。
 * icon は lucide アイコンのプリセットキー。現状は 'list-filter' 固定で、選択 UI は次段。
 */
export const customViewSchema = z
  .object({
    id: z.string(),
    name: z.string().min(1).max(50),
    icon: z.string().default('list-filter'),
    query: z.string().default(''),
    view: contentsViewSchema
  })
  .strict();

export type CustomView = z.infer<typeof customViewSchema>;

/** 指紋計算の出荷時デフォルト（全種別 ON）。既存の取り込み動作を変えないため */
const DEFAULT_FINGERPRINT_ON_UPLOAD = { image: true, video: true, audio: true } as const;

/**
 * 重複検出に使う指紋（画像・動画の知覚ハッシュ / 音声の音響指紋）を
 * **取り込み（finalize）時に計算するか**の種別ごとの ON/OFF。
 *
 * まとめて 1 つの ON/OFF にしないのは、計算コストが種別で桁違いだから
 * （画像は 1 ページ数 ms、動画は 16 フレーム抽出で 1 本あたり秒単位、
 * 音声は外部コマンド fpcalc に依存）。「動画だけ切る」が自然な要求になる。
 *
 * OFF はこれから取り込む分にだけ効き、計算済みの指紋は消さない。
 * audio は fpcalc が無い環境では ON でも計算されない（計算側が縮退する）。
 */
export const fingerprintOnUploadSchema = z
  .object({
    /** 画像・漫画・CG集・PDF（ページ画像の知覚ハッシュ） */
    image: z.boolean().default(DEFAULT_FINGERPRINT_ON_UPLOAD.image),
    /** 動画（16 フレーム抽出） */
    video: z.boolean().default(DEFAULT_FINGERPRINT_ON_UPLOAD.video),
    /** 音声（音響指紋。fpcalc が必要） */
    audio: z.boolean().default(DEFAULT_FINGERPRINT_ON_UPLOAD.audio)
  })
  .strict();

/** 重複検出まわりのサーバー全体設定 */
export const duplicatesSettingsSchema = z
  .object({
    fingerprintOnUpload: fingerprintOnUploadSchema.default(() => ({
      ...DEFAULT_FINGERPRINT_ON_UPLOAD
    }))
  })
  .strict();

export type FingerprintOnUploadSettings = z.infer<typeof fingerprintOnUploadSchema>;
export type DuplicatesSettings = z.infer<typeof duplicatesSettingsSchema>;

/** 重複検出設定の出荷時デフォルト（defaults.ts / テストからも参照） */
export const defaultDuplicatesSettings: DuplicatesSettings = {
  fingerprintOnUpload: { ...DEFAULT_FINGERPRINT_ON_UPLOAD }
};

/** アップロード1ファイルの上限・ディスク予約の値域（バイト）。
 *
 * 下限 1 MiB / 上限 1 TiB はどちらのキーにも共通で使う。下限が低すぎると誤操作で
 * 実用にならない上限を設定できてしまい、上限が高すぎても値域チェックの意味が薄れる。
 */
/** アップロード設定の値域。設定画面（UploadSettingsPanel）も同じ値で入力を確かめるので export する */
export const MIN_UPLOADS_BYTES = 1024 * 1024; // 1 MiB
export const MAX_UPLOADS_BYTES = 1024 * 1024 * 1024 * 1024; // 1 TiB

/** 1ファイルの上限の出荷時デフォルト（50 GiB）。cbz 化前の漫画・CG集や長尺動画1本を十分カバーする */
const DEFAULT_MAX_FILE_BYTES = 50 * 1024 * 1024 * 1024;
/** ディスク予約の出荷時デフォルト（1 GiB）。空き容量チェックが 0 ギリギリまで許可しないための余白 */
const DEFAULT_DISK_RESERVE_BYTES = 1024 * 1024 * 1024;
/**
 * ブラウザ拡張から届いた、まだ取り込んでいない作品ファイル（採録の束）全体の上限の出荷時デフォルト
 * （64 GiB）。動画（1 束 16 GiB まで）を複数持てるように 20 GiB から上げた（§14-6）
 */
export const DEFAULT_INBOX_FILES_TOTAL_BYTES = 64 * 1024 * 1024 * 1024;

/** アップロード履歴（upload_tasks）の保持日数。終わってからこの日数を過ぎた行は作成時に消す */
export const DEFAULT_TASK_HISTORY_RETENTION_DAYS = 365;
export const MIN_TASK_HISTORY_RETENTION_DAYS = 1;
export const MAX_TASK_HISTORY_RETENTION_DAYS = 3650;

/**
 * 採録の作品ファイル（束）の kind。`server/helpers/inbox/files/collectedFilesSchema.ts` の
 * `COLLECTED_FILE_KIND_LIMITS` のキーと同じ（あちらは `path` を引くので、フロントが値として
 * import するこのファイルからは読めない。一致は schema.test.ts で確かめる）
 */
const INBOX_FILE_KINDS = ['images', 'video', 'audio', 'text', 'other'] as const;

/** 本体にする束の優先順の出荷時デフォルト（画像 > 動画 > 音声 > 本文 > その他） */
const defaultInboxMainKindOrder = () => [...INBOX_FILE_KINDS];

/** 差分の作品形式の出荷時デフォルト（画像 → CG集、音声 → 音声作品） */
const defaultInboxVariantContentTypes = () => ({ images: 'cg' as const, audio: 'voice' as const });

/**
 * アップロードの安全弁（`data/settings.json` の uploads）。
 *
 * - `maxFileBytes`: 1ファイルあたりの上限。TUS の `Upload-Length` と比較する
 * - `diskReserveBytes`: 常に残しておく空き容量。`data` の空き容量からこれを引いた分までしか
 *   受け付けない（OS やログの書き込み余地を潰さないための下駄）
 * - `inboxFilesTotalBytes`: 採録の作品ファイル（未取り込みの束）全体の合計上限。宣言時に判定する
 * - `inboxMainKindOrder`: 取り込みで本体にする束の優先順（kind の並べ替え。重複不可）。
 *   読み手は必ず `normalizeKindOrder` を通す
 * - `inboxVariantContentTypes`: 束を差分にするときの作品形式の既定（種類ごと。動画・本文・その他は
 *   合う形式が 1 つなので持たない）
 * - `taskHistoryRetentionDays`: アップロード履歴を終了後に残す日数（1〜3650・既定 365）
 *
 * 再起動なしで次のアップロードから効かせるため、中継のたびに設定ファイルを読み直す
 * （プロセス起動時にメモリへ固定しない）。
 */
export const uploadsSettingsSchema = z
  .object({
    maxFileBytes: z
      .number()
      .int()
      .min(MIN_UPLOADS_BYTES)
      .max(MAX_UPLOADS_BYTES)
      .default(DEFAULT_MAX_FILE_BYTES),
    diskReserveBytes: z
      .number()
      .int()
      .min(MIN_UPLOADS_BYTES)
      .max(MAX_UPLOADS_BYTES)
      .default(DEFAULT_DISK_RESERVE_BYTES),
    inboxFilesTotalBytes: z
      .number()
      .int()
      .min(MIN_UPLOADS_BYTES)
      .max(MAX_UPLOADS_BYTES)
      .default(DEFAULT_INBOX_FILES_TOTAL_BYTES),
    inboxMainKindOrder: z
      .array(z.enum(INBOX_FILE_KINDS))
      .max(INBOX_FILE_KINDS.length)
      .refine((order) => new Set(order).size === order.length, '重複した kind は指定できません')
      .default(defaultInboxMainKindOrder),
    inboxVariantContentTypes: z
      .object({
        images: z.enum(['manga', 'cg', 'image']),
        audio: z.enum(['voice', 'audio'])
      })
      .strict()
      .default(defaultInboxVariantContentTypes),
    taskHistoryRetentionDays: z
      .number()
      .int()
      .min(MIN_TASK_HISTORY_RETENTION_DAYS)
      .max(MAX_TASK_HISTORY_RETENTION_DAYS)
      .default(DEFAULT_TASK_HISTORY_RETENTION_DAYS)
  })
  .strict();

export type UploadsSettings = z.infer<typeof uploadsSettingsSchema>;

/** アップロード設定の出荷時デフォルト（defaults.ts / テストからも参照） */
export const defaultUploadsSettings: UploadsSettings = {
  maxFileBytes: DEFAULT_MAX_FILE_BYTES,
  diskReserveBytes: DEFAULT_DISK_RESERVE_BYTES,
  inboxFilesTotalBytes: DEFAULT_INBOX_FILES_TOTAL_BYTES,
  inboxMainKindOrder: defaultInboxMainKindOrder(),
  inboxVariantContentTypes: defaultInboxVariantContentTypes(),
  taskHistoryRetentionDays: DEFAULT_TASK_HISTORY_RETENTION_DAYS
};

/**
 * サーバー全体の設定。
 *
 * v15 で **viewer / views をユーザー個人の設定へ分離**した（UserSetting テーブル）。
 * viewerSettingsSchema / customViewSchema 自体は helpers/userSettings が再利用する
 * ため export したまま残す。
 *
 * stats / duplicates / uploads / imageImport は v15 のまま追加した（既定値もキー名も変えないキー追加なので
 * migration 不要。補完は .default() が行う）。version を上げるのは既定値の変更・
 * キー名の変更のときだけ。
 */
export const appSettingsSchema = z
  .object({
    version: z.literal(15),
    video: videoSettingsSchema,
    // .default() 必須: v10 世代クライアントの contentsView 無し PUT を通すため
    contentsView: contentsViewSchema.default(() => ({ ...defaultContentsView })),
    completionLists: z.array(completionListSchema),
    // .default() 必須: stats を知らない既存 settings.json / 旧世代クライアントの PUT を通すため
    // （無いと .strict() 側ではなく必須キー欠損で parse に失敗し、設定全体が既定へリセットされる）
    stats: statsSettingsSchema.default(() => ({ ...defaultStatsSettings })),
    // .default() 必須: stats と同じ理由（duplicates を知らない設定ファイル・クライアントを弾かない）。
    // ネストしたオブジェクトは毎回作り直す（静的オブジェクトを共有するとパース結果同士が
    // 同じ参照を指し、片方への破壊的変更がもう片方を汚染する）
    duplicates: duplicatesSettingsSchema.default(() => ({
      fingerprintOnUpload: { ...DEFAULT_FINGERPRINT_ON_UPLOAD }
    })),
    // .default() 必須: stats / duplicates と同じ理由（uploads を知らない設定ファイル・
    // クライアントの PUT を弾かない）
    uploads: uploadsSettingsSchema.default(() => ({
      maxFileBytes: DEFAULT_MAX_FILE_BYTES,
      diskReserveBytes: DEFAULT_DISK_RESERVE_BYTES,
      inboxFilesTotalBytes: DEFAULT_INBOX_FILES_TOTAL_BYTES,
      inboxMainKindOrder: defaultInboxMainKindOrder(),
      inboxVariantContentTypes: defaultInboxVariantContentTypes(),
      taskHistoryRetentionDays: DEFAULT_TASK_HISTORY_RETENTION_DAYS
    })),
    // .default() 必須: uploads と同じ理由（imageImport を知らない設定ファイル・クライアントを弾かない）
    imageImport: imageImportSettingsSchema.default(() => createDefaultImageImportSettings())
  })
  .strict();

export type ViewerDirection = z.infer<typeof viewerDirectionSchema>;
export type ViewerDirectionSource = z.infer<typeof viewerDirectionSourceSchema>;
export type ViewerLayout = z.infer<typeof viewerLayoutSchema>;
export type ViewerPageMode = z.infer<typeof viewerPageModeSchema>;
export type ViewerSurface = z.infer<typeof viewerSurfaceKeySchema>;
export type ViewerSurfaceSettings = z.infer<typeof viewerSurfaceSchema>;
export type ViewerContentTypeSettings = z.infer<typeof viewerContentTypeSchema>;
export type TextViewerContentTypeSettings = z.infer<typeof textViewerContentTypeSchema>;
export type ViewerSettings = z.infer<typeof viewerSettingsSchema>;
export type VideoOutputCodec = z.infer<typeof videoOutputCodecSchema>;
export type VideoSettings = z.infer<typeof videoSettingsSchema>;
export type CompletionListRelation = z.infer<typeof completionListRelationSchema>;
export type CompletionList = z.infer<typeof completionListSchema>;
export type AppSettings = z.infer<typeof appSettingsSchema>;
