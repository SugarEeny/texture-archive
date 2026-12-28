/**
 * 蔵書側（DB のメタデータだけで出せる分）の集計。DB には触らない純粋関数で、
 * 呼び出し側が `findMany` で取った最小フィールドの配列をそのまま受ける。
 *
 * 数字を嘘にしないための不変条件が 3 つある。
 * 1. **論理削除（`deletedAt != null`）は全ての集計から除く** — 含めると `/contents` の
 *    totalCount と食い違う。ゴミ箱の内訳は別の集計（admin 限定）の役目。
 * 2. **バリアント（`parentContentId != null`）は作品数・長さから除き、容量には含める** —
 *    一覧は `filterBuilder.ts` の `parentContentId: null` で本体しか返さないので作品数は
 *    本体のみ。一方バリアントは実際にディスクを食っているのでバイト数には算入する。
 * 3. **合計は全体値・タイトルを返す配列だけ視聴制限で絞る** — storage の
 *    `aggregateUsage` と同じく `rows` と `visibleIds` を引数で分離して構造的に保証する。
 *
 * `ContentFile.fileSize` は BigInt で来る。**呼び出し側で `Number()` へ正規化**してから
 * 渡すこと（`0 + bigint` は TypeError になるため、bigint を集計層より奥に入れない）。
 */

import { toStatMonth, type StatDayOptions } from './dayBoundary';

/**
 * `ContentFile.length` が何の単位かは contentTypeId が決める。
 * 正は `server/helpers/fileLength.ts`（表示側は `src/utils/progressLabel.ts`）。
 */
const LENGTH_UNIT_BY_TYPE: Record<string, 'page' | 'ms' | 'char'> = {
  manga: 'page',
  cg: 'page',
  image: 'page',
  video: 'ms',
  audio: 'ms',
  voice: 'ms',
  novel: 'char'
};

/** image だけは 1 ファイル = 1 ページで length を持たないため、ページ数をファイル数で数える */
const PAGES_FROM_FILE_COUNT = 'image';

/**
 * 欠番を列挙する巻数の範囲上限。巻数の桁を打ち間違えた 1 件（例: 20260814）で
 * 欠番リストが数千万件に膨れ上がるのを防ぐ。超えたシリーズは入力ミスとみなし捨てる。
 */
const MAX_SERIES_SPAN = 1000;

/** 集計に必要な Content の最小フィールド */
export interface LibraryContentRow {
  id: number;
  title: string;
  contentTypeId: string;
  parentContentId: number | null;
  deletedAt: Date | null;
  createdAt: Date;
  thumbnailPath: string | null;
  score: number | null;
  seriesId: number | null;
  volNumber: number | null;
}

/** 集計に必要な ContentFile の最小フィールド */
export interface LibraryFileRow {
  contentId: number;
  /** 単位は作品の contentTypeId が決める（ページ数 / ミリ秒 / 文字数）。未取得は null */
  length: number | null;
  /** `ContentFile.fileSize` を呼び出し側で `Number()` 正規化した値 */
  bytes: number;
}

export interface AggregateLibraryInput {
  rows: LibraryContentRow[];
  /** 視聴制限で見える作品の id。null は制限なし */
  visibleIds: Set<number> | null;
  files: LibraryFileRow[];
  /** タグ付けの有無だけを見る。`contentTagAssignment.findMany` / `groupBy` の結果 */
  tagAssignments: { contentId: number }[];
  contentTypes: { id: string; name: string }[];
  series: { id: number; title: string }[];
  /** 成長曲線の月バケットを切る境界設定 */
  dayOptions: StatDayOptions;
}

export interface LibraryTypeBreakdown {
  id: string;
  name: string;
  /** 本体のみ（バリアント除外） */
  count: number;
  /** バリアント込み（ディスクの実態） */
  bytes: number;
  /** manga / cg / image */
  pages: number;
  /** video / audio / voice */
  durationMs: number;
  /** novel */
  chars: number;
}

export interface LibraryGrowthPoint {
  /** `YYYY-MM` */
  month: string;
  added: number;
  addedBytes: number;
  total: number;
  totalBytes: number;
}

/** 分子と分母を両方返す（率の丸め方は表示側に委ねる） */
export interface LibraryHealth {
  /** 分母。本体かつ未削除の作品数 */
  total: number;
  untagged: number;
  /** score が 0（既定値）または null */
  unrated: number;
  missingThumbnail: number;
  noSeries: number;
}

export interface SeriesGap {
  seriesId: number;
  title: string;
  /** 欠番を探した範囲（視聴制限を通した巻の最小 / 最大） */
  from: number;
  to: number;
  missing: number[];
}

export interface AggregateLibraryResult {
  contentTypes: LibraryTypeBreakdown[];
  growth: LibraryGrowthPoint[];
  health: LibraryHealth;
  /** 視聴制限を適用済み。欠番の多い順 */
  seriesGaps: SeriesGap[];
  /** バリアントが占める総バイト数（本体と重複して持っている分） */
  variantBytes: number;
  totals: Omit<LibraryTypeBreakdown, 'id' | 'name'>;
}

interface FileStat {
  bytes: number;
  length: number;
  fileCount: number;
}

const EMPTY_STAT: FileStat = { bytes: 0, length: 0, fileCount: 0 };

export function aggregateLibrary(input: AggregateLibraryInput): AggregateLibraryResult {
  const { rows, visibleIds, files, tagAssignments, contentTypes, series, dayOptions } = input;

  const statByContentId = foldFiles(files);
  const statOf = (id: number): FileStat => statByContentId.get(id) ?? EMPTY_STAT;
  const tagged = new Set(tagAssignments.map((a) => a.contentId));

  const live = rows.filter((r) => r.deletedAt === null);
  const roots = live.filter((r) => r.parentContentId === null);

  let variantBytes = 0;
  for (const r of live) {
    if (r.parentContentId !== null) variantBytes += statOf(r.id).bytes;
  }

  const breakdown = aggregateTypes(live, roots, statOf, contentTypes);
  return {
    contentTypes: breakdown,
    growth: aggregateGrowth(live, roots, statOf, dayOptions),
    health: aggregateHealth(roots, tagged),
    seriesGaps: detectSeriesGaps(roots, series, visibleIds),
    variantBytes,
    totals: sumBreakdown(breakdown)
  };
}

/** ループ内 find を避けるため、ファイル行は先に contentId で 1 回だけ畳む */
function foldFiles(files: LibraryFileRow[]): Map<number, FileStat> {
  const acc = new Map<number, FileStat>();
  for (const f of files) {
    let cur = acc.get(f.contentId);
    if (!cur) {
      cur = { bytes: 0, length: 0, fileCount: 0 };
      acc.set(f.contentId, cur);
    }
    cur.bytes += f.bytes;
    cur.length += f.length ?? 0;
    cur.fileCount++;
  }
  return acc;
}

type TypeAcc = Omit<LibraryTypeBreakdown, 'id' | 'name'>;

const emptyAcc = (): TypeAcc => ({ count: 0, bytes: 0, pages: 0, durationMs: 0, chars: 0 });

function aggregateTypes(
  live: LibraryContentRow[],
  roots: LibraryContentRow[],
  statOf: (id: number) => FileStat,
  contentTypes: { id: string; name: string }[]
): LibraryTypeBreakdown[] {
  const acc = new Map<string, TypeAcc>();
  const at = (key: string): TypeAcc => {
    let cur = acc.get(key);
    if (!cur) {
      cur = emptyAcc();
      acc.set(key, cur);
    }
    return cur;
  };

  // 容量はバリアントも自身の種別へ計上する（各行をちょうど 1 回数える）
  for (const r of live) at(r.contentTypeId).bytes += statOf(r.id).bytes;
  // 作品数と長さは本体のみ。バリアントは同じ作品の別形式なので足すと蔵書量が水増しされる
  for (const r of roots) {
    const cur = at(r.contentTypeId);
    cur.count++;
    addLength(cur, r.contentTypeId, statOf(r.id));
  }

  // マスタ配列を軸に map するので、作品が 0 件の種別も欠落しない
  return contentTypes
    .map((t) => ({ id: t.id, name: t.name, ...(acc.get(t.id) ?? emptyAcc()) }))
    .sort((a, b) => b.bytes - a.bytes);
}

function addLength(acc: TypeAcc, contentTypeId: string, stat: FileStat): void {
  const unit = LENGTH_UNIT_BY_TYPE[contentTypeId];
  if (unit === 'ms') acc.durationMs += stat.length;
  else if (unit === 'char') acc.chars += stat.length;
  else if (unit === 'page') {
    acc.pages += contentTypeId === PAGES_FROM_FILE_COUNT ? stat.fileCount : stat.length;
  }
}

/**
 * contentTypeId は Content の必須 FK なので、マスタに無い種別は通常あり得ない。
 * 合計を内訳の畳み込みで作ることで「内訳の合計 = 総計」を常に成立させる。
 */
function sumBreakdown(breakdown: LibraryTypeBreakdown[]): TypeAcc {
  const totals = emptyAcc();
  for (const t of breakdown) {
    totals.count += t.count;
    totals.bytes += t.bytes;
    totals.pages += t.pages;
    totals.durationMs += t.durationMs;
    totals.chars += t.chars;
  }
  return totals;
}

/** `YYYY-MM` を 1 か月進める。Date を経由するとプロセス TZ に依存するので文字列で計算する */
function nextMonth(month: string): string {
  const year = Number(month.slice(0, 4));
  const mon = Number(month.slice(5, 7));
  if (mon === 12) return `${year + 1}-01`;
  return `${year}-${String(mon + 1).padStart(2, '0')}`;
}

/** `YYYY-MM` 同士の月数の差。0 埋めの繰り返し回数を先に確定させるために使う */
function monthDiff(from: string, to: string): number {
  const years = Number(to.slice(0, 4)) - Number(from.slice(0, 4));
  return years * 12 + (Number(to.slice(5, 7)) - Number(from.slice(5, 7)));
}

function aggregateGrowth(
  live: LibraryContentRow[],
  roots: LibraryContentRow[],
  statOf: (id: number) => FileStat,
  opt: StatDayOptions
): LibraryGrowthPoint[] {
  const added = new Map<string, { count: number; bytes: number }>();
  const at = (key: string): { count: number; bytes: number } => {
    let cur = added.get(key);
    if (!cur) {
      cur = { count: 0, bytes: 0 };
      added.set(key, cur);
    }
    return cur;
  };

  // 月バケットは必ず toStatMonth を通す（getMonth 等はプロセス TZ で 1 か月ずれる）
  for (const r of live) at(toStatMonth(r.createdAt.getTime(), opt)).bytes += statOf(r.id).bytes;
  for (const r of roots) at(toStatMonth(r.createdAt.getTime(), opt)).count++;

  const months = [...added.keys()].sort();
  if (months.length === 0) return [];

  // 折れ線が飛ばないよう、作品を足さなかった月も 0 増分として埋める
  const first = months[0];
  const span = monthDiff(first, months[months.length - 1]);
  const points: LibraryGrowthPoint[] = [];
  let month = first;
  let total = 0;
  let totalBytes = 0;
  for (let i = 0; i <= span; i++) {
    const cur = added.get(month) ?? { count: 0, bytes: 0 };
    total += cur.count;
    totalBytes += cur.bytes;
    points.push({ month, added: cur.count, addedBytes: cur.bytes, total, totalBytes });
    month = nextMonth(month);
  }
  return points;
}

function aggregateHealth(roots: LibraryContentRow[], tagged: Set<number>): LibraryHealth {
  const health: LibraryHealth = {
    total: roots.length,
    untagged: 0,
    unrated: 0,
    missingThumbnail: 0,
    noSeries: 0
  };
  for (const r of roots) {
    if (!tagged.has(r.id)) health.untagged++;
    if (!r.score) health.unrated++;
    if (!r.thumbnailPath) health.missingThumbnail++;
    if (r.seriesId === null) health.noSeries++;
  }
  return health;
}

/**
 * 同一シリーズ内の `volNumber` の欠番を列挙する。
 *
 * **所持判定は全作品から / 範囲は見える作品から**取るのが要点。所持判定まで
 * `visibleIds` で絞ると視聴制限された巻が「抜けている」と嘘になり、逆に範囲まで
 * 全作品から取ると、見えない巻の存在が欠番リストから漏れる。
 */
function detectSeriesGaps(
  roots: LibraryContentRow[],
  series: { id: number; title: string }[],
  visibleIds: Set<number> | null
): SeriesGap[] {
  const titleById = new Map(series.map((s) => [s.id, s.title]));
  const ownedBySeries = new Map<number, Set<number>>();
  const rangeBySeries = new Map<number, { from: number; to: number }>();

  for (const r of roots) {
    // 小数巻（1.5 等）は連番に乗らないため、所持にも範囲にも入れない
    if (r.seriesId === null || r.volNumber === null || !Number.isInteger(r.volNumber)) continue;
    const owned = ownedBySeries.get(r.seriesId) ?? new Set<number>();
    owned.add(r.volNumber);
    ownedBySeries.set(r.seriesId, owned);

    if (visibleIds !== null && !visibleIds.has(r.id)) continue;
    const range = rangeBySeries.get(r.seriesId);
    if (!range) rangeBySeries.set(r.seriesId, { from: r.volNumber, to: r.volNumber });
    else {
      range.from = Math.min(range.from, r.volNumber);
      range.to = Math.max(range.to, r.volNumber);
    }
  }

  const gaps: SeriesGap[] = [];
  for (const [seriesId, range] of rangeBySeries) {
    const title = titleById.get(seriesId);
    if (title === undefined || range.to - range.from >= MAX_SERIES_SPAN) continue;
    const owned = ownedBySeries.get(seriesId) ?? new Set<number>();
    const missing: number[] = [];
    for (let v = range.from; v <= range.to; v++) {
      if (!owned.has(v)) missing.push(v);
    }
    if (missing.length > 0) gaps.push({ seriesId, title, from: range.from, to: range.to, missing });
  }

  return gaps.sort((a, b) => b.missing.length - a.missing.length || a.seriesId - b.seriesId);
}
