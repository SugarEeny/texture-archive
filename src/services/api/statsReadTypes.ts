/**
 * 統計の読み取り系 7 本（`GET /stats/*`）のレスポンス型とクエリ型。
 *
 * サーバー側 `server/helpers/stats/aggregate*.ts` の export と 1 対 1 に対応する。
 * 実装（`statsApi.ts`）から分けてあるのは行数規約（サービス 300 行）に収めるためで、
 * 消費側は従来どおり `import type { ... } from "../services/api"` で参照してよい。
 *
 * **BigInt はサーバー側で number 化済み**なので、ここでは素直に number として扱う。
 */

/** 集計対象。me = 自分のみ / all = 全ユーザー */
export type StatsScope = 'me' | 'all';

/** 時間軸の粒度。サーバーの `STATS_GRANULARITIES` と同じ語彙 */
export type StatsGranularity = 'day' | 'month' | 'year' | 'weekday' | 'hour' | 'weekdayHour';

/** ランキングの指標。price / cost-per-hour は **admin 限定**（非 admin には 403） */
export type StatsRankingMetric = 'time' | 'count' | 'bytes' | 'size' | 'price' | 'cost-per-hour';

/**
 * 7 本すべてが受ける共通クエリ。**undefined のキーは URL に載せない。**
 * サーバーは「全期間」を固定値（1970-01-01 / 9999-12-31）で持っており、
 * 空文字や現在時刻を送ると同じ要求が毎回別のキャッシュキーになる。
 */
export interface StatsQueryParams {
  scope?: StatsScope;
  /** ISO 文字列。`resolvePeriodRange()` の戻り値をそのまま渡す（全期間なら undefined） */
  from?: string;
  to?: string;
  granularity?: StatsGranularity;
}

export interface StatsListParams extends StatsQueryParams {
  /** 一覧の件数上限。サーバー側で 200 に頭打ちされる */
  limit?: number;
}

export interface StatsRankingParams extends StatsListParams {
  /** 既定は time */
  metric?: StatsRankingMetric;
}

/** 要求した条件のこだま。グラフの軸ラベルに使う */
export interface StatsEnvelope {
  scope: StatsScope;
  /** ISO 文字列。未指定ならサーバー既定（= 全期間の固定値）が返る */
  from: string;
  to: string;
}

/** 軸によらず同じ形の消費量。read / skimmed は読了閾値の適用後 */
export interface StatsUsage {
  activeMs: number;
  /** 動画・音声が作品尺で進んだ時間 */
  contentMs: number;
  sessions: number;
  /** 件数系に数えるセッション数（3 秒未満の空振りを除く） */
  countedSessions: number;
  readPages: number;
  skimmedPages: number;
  readChars: number;
  skimmedChars: number;
}

/**
 * `key` の書式は granularity で決まる（day=`YYYY-MM-DD` / month=`YYYY-MM` / year=`YYYY` /
 * weekday=`0`〜`6` / hour=`00`〜`23` / weekdayHour=`3-21`）。**観測が無いキーは返らない**
 */
export interface StatsActivityBucket extends StatsUsage {
  key: string;
}

export interface StatsStreak {
  /** 最後の閲覧が今日でも昨日でもなければ 0 */
  current: number;
  longest: number;
  /** `YYYY-MM-DD`。記録が無ければ null */
  lastDay: string | null;
}

export interface StatsActivity extends StatsEnvelope {
  granularity: StatsGranularity;
  buckets: StatsActivityBucket[];
  streak: StatsStreak;
  totals: StatsUsage & { viewedContents: number };
}

export interface StatsTransferUsage {
  bytesDown: number;
  bytesUp: number;
  requests: number;
}

export interface StatsTransferBucket extends StatsTransferUsage {
  key: string;
}

export interface StatsTransferCategory extends StatsTransferUsage {
  /** video / page / thumbnail など。何にバイトを使ったか */
  category: string;
}

export interface StatsTransfer extends StatsEnvelope {
  granularity: StatsGranularity;
  buckets: StatsTransferBucket[];
  categories: StatsTransferCategory[];
  totals: StatsTransferUsage;
}

export interface StatsContentTypeBreakdown {
  id: string;
  name: string;
  /** 本体のみ（バリアント除外） */
  count: number;
  /** バリアント込み（ディスクの実態） */
  bytes: number;
  pages: number;
  durationMs: number;
  chars: number;
}

export interface StatsGrowthPoint {
  /** `YYYY-MM` */
  month: string;
  added: number;
  addedBytes: number;
  /** 蔵書の最初からの累積（期間で切っても数え直さない） */
  total: number;
  totalBytes: number;
}

/** 取得形態の内訳（本体かつ未削除の作品数） */
export interface StatsAcquisition {
  purchase: number;
  subscription: number;
  socialMedia: number;
  none: number;
}

/** `from` / `to` は **growth の切り出しにしか効かない**（蔵書量は期間の量ではない） */
export interface StatsLibrary extends StatsEnvelope {
  contentTypes: StatsContentTypeBreakdown[];
  totals: Omit<StatsContentTypeBreakdown, 'id' | 'name'>;
  /** バリアントが本体と重複して持っている総バイト数 */
  variantBytes: number;
  growth: StatsGrowthPoint[];
  acquisition: StatsAcquisition;
}

/** 分子と分母を両方返す（率の丸め方は表示側の責務） */
export interface StatsLibraryHealth {
  /** 分母。本体かつ未削除の作品数 */
  total: number;
  untagged: number;
  unrated: number;
  missingThumbnail: number;
  noSeries: number;
}

export interface StatsSeriesGap {
  seriesId: number;
  title: string;
  /** 欠番を探した範囲（見える巻の最小 / 最大） */
  from: number;
  to: number;
  missing: number[];
}

export interface StatsTrashContent {
  id: number;
  title: string;
  bytes: number;
  deletedAt: string;
}

export interface StatsTrash {
  count: number;
  bytes: number;
  /** **admin にしか返らない**（削除済み作品のタイトルを含むため） */
  contents?: StatsTrashContent[];
}

/** 健全性は「今の蔵書」の話なので期間を返さない */
export interface StatsHealth {
  scope: StatsScope;
  health: StatsLibraryHealth;
  seriesGaps: StatsSeriesGap[];
  variantBytes: number;
  trash: StatsTrash;
}

/** 指標が違っても同じ形。補助表示ぶんだけ任意フィールドが増える */
export interface StatsRankingEntry {
  contentId: number;
  title: string;
  contentTypeId: string;
  /** 指標の値。並び順はこの値で決まる */
  value: number;
  activeMs?: number;
  sessions?: number;
  bytes?: number;
  /** ページ数 / ミリ秒 / 文字数。単位は contentTypeId が決める */
  length?: number;
  amount?: number;
  viewedMs?: number;
}

export interface StatsRankings extends StatsEnvelope {
  metric: StatsRankingMetric;
  order: 'asc' | 'desc';
  entries: StatsRankingEntry[];
  /** 名前を出せない分（削除済み）の合算 */
  hidden: { contents: number; value: number };
}

export interface StatsTagUsage {
  id: number;
  title: string;
  /** 付いている作品数（見える作品だけで数える） */
  contents: number;
  activeMs: number;
  sessions: number;
}

export interface StatsTags extends StatsEnvelope {
  tags: StatsTagUsage[];
  /** limit で切る前の総数 */
  totalTags: number;
  untagged: { contents: number };
}

export interface StatsMonthlySpending {
  /** `YYYY-MM` */
  month: string;
  /** 購入 + サブスクの合計。グラフの主役の値 */
  amount: number;
  /** 購入 PriceRecord の件数。**サブスクの課金イベントは含まない**（既存の意味を保つ） */
  count: number;
  purchaseAmount: number;
  subscriptionAmount: number;
  /** サブスクの課金イベント件数 */
  subscriptionCount: number;
}

/** 年次ロールアップ。月次の畳み込みで厳密に求まるので同一レスポンスに同梱する */
export interface StatsYearlySpending {
  /** `YYYY` */
  year: string;
  amount: number;
  count: number;
  purchaseAmount: number;
  subscriptionAmount: number;
  subscriptionCount: number;
}

/** 契約の対象。プランは作家のプラン / プラットフォームは定額サービス */
export type StatsContractTargetKind = 'plan' | 'platform';

/**
 * 継続中サブスクの固定費。**過去の集計ではなく「今後いくら出ていくか」**を示す
 * 唯一の指標で、解約判断の直接の材料になる。
 */
export interface StatsSubscriptionRunning {
  /** 継続中 かつ cycle≠once の月額換算合計（yearly は 1/12） */
  monthlyAmount: number;
  /** monthlyAmount * 12 */
  yearlyAmount: number;
  activeCount: number;
}

/**
 * 対象（プラン / プラットフォーム）単位のコスパ。
 * 作品ごとの按分をしない代わりにこれを出す（按分より正直な数字になる）。
 */
export interface StatsSubscriptionCostEntry {
  targetKind: StatsContractTargetKind;
  targetId: number;
  name: string;
  /** その対象への支払総額（期間内） */
  amount: number;
  /** その対象由来の作品の総閲覧時間（**全期間**。作品別コスパと同じ非対称） */
  viewedMs: number;
  yenPerHour: number;
}

/** 支払いは続いているが新規取得も閲覧も無い契約。金銭統計で唯一「行動を促す」指標 */
export interface StatsDormantSubscription {
  targetKind: StatsContractTargetKind;
  targetId: number;
  name: string;
  /** 月額換算（yearly は 1/12） */
  monthlyAmount: number;
  /** 契約が続いている月数 */
  monthsActive: number;
  /** これまでに払った総額 */
  totalPaid: number;
  /** `YYYY-MM-DD`。一度も取得していなければ null */
  lastAcquiredAt: string | null;
  /** `YYYY-MM-DD`。一度も閲覧していなければ null */
  lastViewedAt: string | null;
}

/** 契約タイムライン（ガント）の 1 本。再契約の間隔が見える */
export interface StatsContractSpan {
  targetKind: StatsContractTargetKind;
  targetId: number;
  name: string;
  /** `YYYY-MM` */
  startMonth: string;
  /** `YYYY-MM`。null = 継続中 */
  endMonth: string | null;
  amount: number;
  cycle: 'monthly' | 'yearly' | 'once';
}

export interface StatsSavings {
  listTotal: number;
  paidTotal: number;
  /** 値上がりで買った分は負として算入する */
  savedTotal: number;
  /** 0〜1 の加重平均 */
  averageDiscountRate: number;
  contentCount: number;
}

export interface StatsUnread {
  amount: number;
  count: number;
  /** メーターの分母（閲覧済みも含む蔵書全体） */
  totalAmount: number;
  totalCount: number;
}

export interface StatsCostPerHourEntry {
  contentId: number;
  title: string;
  amount: number;
  viewedMs: number;
  yenPerHour: number;
}

/**
 * 出版社別 / 作家別の支出内訳。
 *
 * **購入分のみ**。サブスクの支払いは作品ではなく契約に紐づくので、作品単位で畳むこの形には
 * 構造上載せられない（載せるには按分が要り、按分は数字を嘘にする）。サブスク側は
 * {@link StatsSubscriptionCostEntry} が対象単位で答える。
 */
export interface StatsSpendingShare {
  id: number;
  name: string;
  amount: number;
  count: number;
}

/** **admin 限定**。非 admin には 403 が返る（{@link StatsForbiddenError}） */
export interface StatsMoney extends StatsEnvelope {
  /** 購入（PriceRecord）の実支出のみ。**サブスクは含まない**（タイル「購入額」の値） */
  paidTotal: number;
  /** サブスク契約の課金イベント合計 */
  subscriptionTotal: number;
  /** paidTotal + subscriptionTotal */
  grandTotal: number;
  monthly: StatsMonthlySpending[];
  yearly: StatsYearlySpending[];
  /** 以下 4 つは作品単位の指標なので**購入分のみ**。サブスクは構造上載らない */
  savings: StatsSavings;
  unread: StatsUnread;
  /** best = 元を取った順 / worst = 高くついた順 */
  costPerHour: { best: StatsCostPerHourEntry[]; worst: StatsCostPerHourEntry[] };
  publisherShare: StatsSpendingShare[];
  /** 複数作家の作品は各作家に満額を計上するため合計は paidTotal と一致しない */
  creatorShare: StatsSpendingShare[];
  /**
   * サブスク系。契約が無ければ running.activeCount = 0 / 配列は空。
   *
   * **`running` と `dormantSubscriptions` は期間フィルタに依らず常に「今」を基準に
   * 全期間で計算される**（`dormantSubscriptions.totalPaid` も期間で切られない）。
   * どちらも「今後いくら出ていくか」「解約し忘れ」という現在の状態を示す指標で、期間で切ると
   * 意味が壊れるため。数字だけ見ると期間指定が効いていないように見えるので、
   * **UI ではその旨を注記で伝えること**。
   */
  running: StatsSubscriptionRunning;
  /** 円/時間の昇順（コスパが良い順）。閲覧 0 の対象は除外される */
  subscriptionCostPerHour: StatsSubscriptionCostEntry[];
  dormantSubscriptions: StatsDormantSubscription[];
  contractTimeline: StatsContractSpan[];
}
