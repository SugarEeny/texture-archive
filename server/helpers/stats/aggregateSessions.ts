/**
 * 閲覧セッション（ViewSession）の集計。
 *
 * ## storage と違い SQL 側で集計する
 * `@prisma/adapter-better-sqlite3` は同期実行なので、`findMany` で全件 materialize すると
 * ViewSession が 10 万行に育った時点で、集計している間は HLS セグメントもページ画像も配信
 * できなくなる。`server/helpers/storage/usage/aggregate.ts` が `findMany` で足りているのは
 * 行数が蔵書数で頭打ちだからで、閲覧ログには同じ前提が無い。
 * そこで時間軸（日 / 月 / 年 / 曜日 / 時間帯）は `$queryRaw` の `strftime` で切り、
 * **返る行を軸のカーディナリティ分だけ**にする。作品軸は `groupBy(['rootContentId'])` で
 * DB 側に畳ませ、タイトル等の突合だけを蔵書側の Map で行う（突合対象は蔵書数で頭打ち）。
 * `findMany` / `groupBy` を使う箇所は必ず `startedAt` の期間で絞る（`@@index([startedAt])`）。
 *
 * ## SQL 側と JS 側の分担
 * - SQL: 期間の絞り込み / 軸のキー生成（`strftime`）/ 合算（`SUM` / `COUNT`）
 * - JS : 滞在バケットへの閾値適用 / ストリークの連続日判定 / 蔵書との突合 / 視聴制限
 *
 * 滞在バケットは固定列なので `SUM(unit_b0)…SUM(unit_b4)` を軸ごとに返し、**閾値の適用は
 * 集約後の値に対して JS 側で行う**（{@link splitByThreshold}）。閾値は種別ごとの設定値なので、
 * SQL では軸 × `content_type_id` × `unit_kind` まで割っておけば足りる。こうしておくと
 * 「閾値を後から変えても過去分に遡って効く」が成立する。
 *
 * ## 日境界
 * 境界はオフセット秒を**パラメータで渡す**だけにして、境界時刻の算出（何時から翌日か）は
 * `dayBoundary.ts` に置いたままにする。SQLite の `strftime` は常に UTC で動くので
 * プロセス TZ には影響されない。日の連続判定（ストリーク）も必ず日付文字列で行う。
 *
 * ## 可視性
 * storage と同じ「合計は全体値・一覧だけ視聴制限で絞る」。**合計側の関数は視聴制限を引数に
 * 取らない**（型として渡せない）ことで構造的に保証し、タイトルを出す
 * {@link buildSessionRanking} だけが `AccessScope` を必須で受ける。
 *
 * ## 注意（DateTime のバインド）
 * `started_at` は TEXT（`2026-08-14T19:00:00.000+00:00`）で、アダプタは `Date` 引数を
 * 同じ書式へ直してバインドする。そのため `$queryRaw` には **`Date` をそのまま渡す**こと。
 * epoch ミリ秒や `toISOString()` の `Z` 付き文字列を渡すと、書式が揃わず範囲比較が黙って
 * 外れる。逆に `SUM` / `COUNT` の戻り値は **bigint** で返るので、必ず {@link num} を通す
 * （`0 + bigint` は TypeError、`JSON.stringify` は 500 になる）。
 */
import { Prisma } from '../prismaClient';
import type { PrismaClient } from '../prismaClient';
import { isContentVisible, type AccessScope } from '../contentScope';
import { toStatDay, type StatDayOptions } from './dayBoundary';
import { readThresholdIndexFor, splitByThreshold, type DwellBuckets } from './dwellBuckets';

/**
 * 件数系の指標（閲覧回数・ストリーク・日別本数）に数える下限。
 * これ未満かつハートビートが 1 度も無いセッションは、StrictMode の二重マウントや
 * 開いてすぐ閉じた分なので件数から外す（合計時間には算入する）。
 */
export const MIN_COUNTED_ACTIVE_MS = 3_000;

const DAY_MS = 86_400_000;

export type SessionAxis = 'day' | 'month' | 'year' | 'weekday' | 'hour' | 'weekdayHour';

/** 集計の対象範囲。`userId` が null なら全ユーザー（scope=all） */
export interface SessionPeriod {
  /** 期間の始まり（含む） */
  from: Date;
  /** 期間の終わり（含む） */
  to: Date;
  userId: string | null;
}

export interface SessionAggregateOptions {
  dayOptions: StatDayOptions;
  /** 種別ごとの読了閾値の上書き（設定値）。未指定は dwellBuckets の既定 */
  readThresholds?: Readonly<Record<string, number>>;
  /** ストリークの「今日」。省略時は `Date.now()` */
  nowMs?: number;
}

/** 軸によらず同じ形の消費量。read / skimmed は閾値適用後の値 */
export interface SessionUsage {
  /** 壁時計の実閲覧時間 */
  activeMs: number;
  /** 動画・音声が作品尺で進んだ時間 */
  contentMs: number;
  /** 全セッション数（件数から外す分も含む） */
  sessions: number;
  /** 件数系に数えるセッション数 */
  countedSessions: number;
  readPages: number;
  skimmedPages: number;
  readChars: number;
  skimmedChars: number;
}

/**
 * 軸ごとの1行。`key` の書式は軸で決まる。
 * day=`YYYY-MM-DD` / month=`YYYY-MM` / year=`YYYY` / weekday=`0`〜`6`（日曜 0）/
 * hour=`00`〜`23` / weekdayHour=`3-21`。**観測されなかったキーは返さない**（穴埋めは表示側）。
 */
export interface SessionBucket extends SessionUsage {
  key: string;
}

export interface SessionStreak {
  /** 現在の連続日数。最後の閲覧が今日でも昨日でもなければ 0 */
  current: number;
  longest: number;
  /** 最後に閲覧した日（`YYYY-MM-DD`）。記録が無ければ null */
  lastDay: string | null;
}

/** 作品軸の1行。**行の同定は rootContentId**（バリアントは親へ集約済み） */
export interface SessionContentStat extends SessionUsage {
  rootContentId: number | null;
  contentTypeId: string;
  /** 作品が物理削除された後に視聴制限を判定するための退避値 */
  maturityRatingSnapshot: string | null;
}

export interface SessionActivity {
  buckets: SessionBucket[];
  streak: SessionStreak;
  totals: SessionUsage & {
    /** 閲覧した作品数（distinct rootContentId。件数から外れる分は数えない） */
    viewedContents: number;
  };
}

export function emptySessionUsage(): SessionUsage {
  return {
    activeMs: 0,
    contentMs: 0,
    sessions: 0,
    countedSessions: 0,
    readPages: 0,
    skimmedPages: 0,
    readChars: 0,
    skimmedChars: 0
  };
}

/**
 * 加算をキー単位で回すための一覧。**定義元は emptySessionUsage 1 つだけ**にしてある
 * （列挙を二重に持つと、指標を足したときに片方だけ更新して静かに合計が合わなくなる）。
 */
const USAGE_KEYS = Object.keys(emptySessionUsage()) as (keyof SessionUsage)[];

function addUsage(target: SessionUsage, src: SessionUsage): void {
  for (const key of USAGE_KEYS) target[key] += src[key];
}

function copyUsage(src: SessionUsage): SessionUsage {
  const usage = emptySessionUsage();
  addUsage(usage, src);
  return usage;
}

export function sumSessionUsage(list: Iterable<SessionUsage>): SessionUsage {
  const total = emptySessionUsage();
  for (const item of list) addUsage(total, item);
  return total;
}

/** SQLite の集計列は bigint で返る。集計層より奥へ bigint を入れない */
type RawNumber = number | bigint | string | null;

function num(value: RawNumber): number {
  return value === null ? 0 : Number(value);
}

/**
 * 軸ごとの strftime 書式と、境界シフトを掛けるか。
 *
 * 境界シフトは集計キー（日 / 月 / 年）にだけ掛け、曜日・時間帯には掛けない
 * （`statDayParts` と同じ規則。深夜 2 時の閲覧は集計上は前日だが、24 時間クロックでは 2 時）。
 */
const AXIS_SPEC: Record<SessionAxis, { format: string; boundary: boolean }> = {
  day: { format: '%Y-%m-%d', boundary: true },
  month: { format: '%Y-%m', boundary: true },
  year: { format: '%Y', boundary: true },
  weekday: { format: '%w', boundary: false },
  hour: { format: '%H', boundary: false },
  weekdayHour: { format: '%w-%H', boundary: false }
};

/** strftime へ渡すオフセット修飾子。`+32400 seconds` のように符号を必ず付ける */
function shiftModifier(opt: StatDayOptions, withBoundary: boolean): string {
  const minutes = opt.tzOffsetMinutes - (withBoundary ? opt.boundaryHour * 60 : 0);
  const seconds = minutes * 60;
  return `${seconds < 0 ? '' : '+'}${seconds} seconds`;
}

/** 件数系に数えるセッションの条件。ハートビートの有無は endedAt > startedAt で見分ける */
const COUNTED_SQL = Prisma.sql`(active_ms >= ${MIN_COUNTED_ACTIVE_MS} OR ended_at > started_at)`;

function periodSql(period: SessionPeriod): Prisma.Sql {
  const range = Prisma.sql`started_at >= ${period.from} AND started_at <= ${period.to}`;
  return period.userId === null ? range : Prisma.sql`${range} AND user_id = ${period.userId}`;
}

/** groupBy 用。生 SQL と同じ期間条件を Prisma の where で表現する */
function periodWhere(period: SessionPeriod): Prisma.ViewSessionWhereInput {
  const range: Prisma.ViewSessionWhereInput = {
    startedAt: { gte: period.from, lte: period.to }
  };
  return period.userId === null ? range : { ...range, userId: period.userId };
}

/**
 * DB 側で集約済みの1グループ（軸 × 種別 × 単位）。生 SQL と `groupBy` の両方をこの形へ
 * 寄せることで、閾値の適用（{@link foldGroup}）を1箇所に閉じ込める。
 */
type AggregatedGroup = { contentTypeId: string; unitKind: string } & Record<
  'activeMs' | 'contentMs' | 'sessions' | 'countedSessions' | 'b0' | 'b1' | 'b2' | 'b3' | 'b4',
  RawNumber
>;

type RawBucketRow = AggregatedGroup & { bucketKey: string };

/**
 * 時間軸の集計。返る行は軸のカーディナリティ分だけで、キーの昇順に並ぶ。
 * セッションは**開始時刻のバケットへ丸ごと**入る（日付をまたいでも分割しない）。
 *
 * **視聴制限は掛からない**（合計は全体値）。作品名を含まないので一覧のような漏れは起きない。
 */
export async function aggregateSessionBuckets(
  db: PrismaClient,
  period: SessionPeriod,
  axis: SessionAxis,
  opt: SessionAggregateOptions
): Promise<SessionBucket[]> {
  const spec = AXIS_SPEC[axis];
  // 書式・オフセットは束縛パラメータで渡す（SQL 文字列を組み立てない）
  const rows = await db.$queryRaw<RawBucketRow[]>(Prisma.sql`
    SELECT strftime(${spec.format}, started_at, ${shiftModifier(opt.dayOptions, spec.boundary)}) AS bucketKey,
           content_type_id AS contentTypeId, unit_kind AS unitKind,
           SUM(active_ms) AS activeMs, SUM(COALESCE(content_ms, 0)) AS contentMs,
           COUNT(*) AS sessions,
           SUM(CASE WHEN ${COUNTED_SQL} THEN 1 ELSE 0 END) AS countedSessions,
           SUM(unit_b0) AS b0, SUM(unit_b1) AS b1, SUM(unit_b2) AS b2,
           SUM(unit_b3) AS b3, SUM(unit_b4) AS b4
      FROM view_sessions
     WHERE ${periodSql(period)}
     GROUP BY bucketKey, contentTypeId, unitKind`);

  const acc = new Map<string, SessionBucket>();
  for (const row of rows) {
    let bucket = acc.get(row.bucketKey);
    if (!bucket) {
      bucket = { key: row.bucketKey, ...emptySessionUsage() };
      acc.set(row.bucketKey, bucket);
    }
    foldGroup(bucket, row, opt);
  }
  return [...acc.values()].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

/**
 * 集約済みの1グループを SessionUsage へ畳む。
 * **滞在バケットへの閾値適用はここだけ**で行う（集約後の値に当てるので、閾値を変えれば
 * 過去分に遡って効く）。単位がページか文字かは unitKind が決める。
 */
function foldGroup(usage: SessionUsage, g: AggregatedGroup, opt: SessionAggregateOptions): void {
  usage.activeMs += num(g.activeMs);
  usage.contentMs += num(g.contentMs);
  usage.sessions += num(g.sessions);
  usage.countedSessions += num(g.countedSessions);
  if (g.unitKind !== 'page' && g.unitKind !== 'char') return; // ms 種別はバケットを使わない
  const buckets: DwellBuckets = [num(g.b0), num(g.b1), num(g.b2), num(g.b3), num(g.b4)];
  const threshold = readThresholdIndexFor(g.contentTypeId, opt.readThresholds);
  const split = splitByThreshold(buckets, threshold);
  if (g.unitKind === 'page') {
    usage.readPages += split.read;
    usage.skimmedPages += split.skimmed;
  } else {
    usage.readChars += split.read;
    usage.skimmedChars += split.skimmed;
  }
}

/**
 * 連続閲覧日数（現在値・最長）。
 *
 * 日の同定は必ず `dayBoundary` と同じ規則の日付文字列で行う。暦日で切ると
 * 深夜の閲覧が翌日に落ちてストリークが毎晩切れる。
 */
export async function aggregateSessionStreak(
  db: PrismaClient,
  period: SessionPeriod,
  opt: SessionAggregateOptions
): Promise<SessionStreak> {
  const modifier = shiftModifier(opt.dayOptions, true);
  const rows = await db.$queryRaw<{ day: string }[]>(Prisma.sql`
    SELECT strftime(${AXIS_SPEC.day.format}, started_at, ${modifier}) AS day
      FROM view_sessions
     WHERE ${periodSql(period)} AND ${COUNTED_SQL}
     GROUP BY day ORDER BY day`);
  const days = rows.map((r) => r.day);
  return computeStreak(days, toStatDay(opt.nowMs ?? Date.now(), opt.dayOptions));
}

/** `YYYY-MM-DD` を通日番号へ。Date.UTC だけを使うのでプロセス TZ に依存しない */
function dayNumber(day: string): number {
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7));
  const date = Number(day.slice(8, 10));
  return Date.UTC(year, month - 1, date) / DAY_MS;
}

/** days は重複なしの昇順であること（SQL の GROUP BY + ORDER BY が保証する） */
function computeStreak(days: string[], today: string): SessionStreak {
  if (days.length === 0) return { current: 0, longest: 0, lastDay: null };

  const nums = days.map(dayNumber);
  let longest = 1;
  let run = 1;
  for (let i = 1; i < nums.length; i++) {
    run = nums[i] === nums[i - 1] + 1 ? run + 1 : 1;
    if (run > longest) longest = run;
  }

  // 今日まだ開いていなくても昨日まで続いていれば「継続中」。今日で切れた判定にすると
  // 日の途中でストリークが 0 に見える
  const last = nums[nums.length - 1];
  const todayNum = dayNumber(today);
  let current = 0;
  if (last === todayNum || last === todayNum - 1) {
    current = 1;
    for (let i = nums.length - 1; i > 0; i--) {
      if (nums[i - 1] !== nums[i] - 1) break;
      current++;
    }
  }
  return { current, longest, lastDay: days[days.length - 1] };
}

/**
 * 閲覧した作品数（distinct rootContentId）。件数系なので短小セッションは除く。
 * `COUNT(DISTINCT)` は NULL を数えないので、作品の分からないセッションは自然に落ちる。
 */
export async function countViewedContents(
  db: PrismaClient,
  period: SessionPeriod
): Promise<number> {
  const rows = await db.$queryRaw<{ n: RawNumber }[]>(Prisma.sql`
    SELECT COUNT(DISTINCT root_content_id) AS n
      FROM view_sessions
     WHERE ${periodSql(period)} AND ${COUNTED_SQL}`);
  return rows.length === 0 ? 0 : num(rows[0].n);
}

/** 時間軸・ストリーク・合計を 1 回で。相互に依存しないので並列で引く */
export async function aggregateSessionActivity(
  db: PrismaClient,
  period: SessionPeriod,
  axis: SessionAxis,
  opt: SessionAggregateOptions
): Promise<SessionActivity> {
  const [buckets, streak, viewedContents] = await Promise.all([
    aggregateSessionBuckets(db, period, axis, opt),
    aggregateSessionStreak(db, period, opt),
    countViewedContents(db, period)
  ]);
  // 1 セッションは必ず 1 バケットにしか入らない（開始時刻で振る）ので、軸によらず合計は一致する
  return { buckets, streak, totals: { ...sumSessionUsage(buckets), viewedContents } };
}

/**
 * 作品軸。**タイトルは付けない**（合計値なので視聴制限も掛けない）。
 * 名前を出す一覧が要るときは {@link buildSessionRanking} へ通すこと。
 */
export async function aggregateSessionsByContent(
  db: PrismaClient,
  period: SessionPeriod,
  opt: SessionAggregateOptions
): Promise<SessionContentStat[]> {
  const where = periodWhere(period);
  const [grouped, counted] = await Promise.all([
    db.viewSession.groupBy({
      by: ['rootContentId', 'contentTypeId', 'unitKind', 'maturityRatingSnapshot'],
      where,
      _sum: {
        activeMs: true,
        contentMs: true,
        unitB0: true,
        unitB1: true,
        unitB2: true,
        unitB3: true,
        unitB4: true
      },
      _count: { _all: true }
    }),
    // 列同士の比較（ended_at > started_at）は fields 参照でしか書けない
    db.viewSession.groupBy({
      by: ['rootContentId'],
      where: {
        ...where,
        OR: [
          { activeMs: { gte: MIN_COUNTED_ACTIVE_MS } },
          { endedAt: { gt: db.viewSession.fields.startedAt } }
        ]
      },
      _count: { _all: true }
    })
  ]);

  const acc = new Map<number | null, SessionContentStat>();
  for (const row of grouped) {
    let stat = acc.get(row.rootContentId);
    if (!stat) {
      stat = {
        rootContentId: row.rootContentId,
        contentTypeId: row.contentTypeId,
        maturityRatingSnapshot: row.maturityRatingSnapshot,
        ...emptySessionUsage()
      };
      acc.set(row.rootContentId, stat);
    }
    // レーティングを後から外した作品はスナップショットが混在する。非 null を優先して
    // 保持する（null を採ると allowUnrated=true のユーザーに素通りする）
    if (stat.maturityRatingSnapshot === null) {
      stat.maturityRatingSnapshot = row.maturityRatingSnapshot;
    }
    const s = row._sum;
    foldGroup(
      stat,
      {
        contentTypeId: row.contentTypeId,
        unitKind: row.unitKind,
        activeMs: s.activeMs,
        contentMs: s.contentMs,
        sessions: row._count._all,
        // 件数は root 単位の別クエリで入れる（ここで足すと種別 × 単位の分だけ重複する）
        countedSessions: 0,
        b0: s.unitB0,
        b1: s.unitB1,
        b2: s.unitB2,
        b3: s.unitB3,
        b4: s.unitB4
      },
      opt
    );
  }
  for (const row of counted) {
    const stat = acc.get(row.rootContentId);
    if (stat) stat.countedSessions = row._count._all;
  }

  return [...acc.values()].sort(
    (a, b) => b.activeMs - a.activeMs || (a.rootContentId ?? 0) - (b.rootContentId ?? 0)
  );
}

/** 一覧に名前を出すために要る蔵書側の最小フィールド */
export interface RankingContentRow {
  id: number;
  title: string;
  contentTypeId: string;
  deletedAt: Date | null;
  maturityRatingId: string | null;
}

export interface SessionVisibility {
  /**
   * rootContentId → 現存する作品行（論理削除済みも含める）。
   * **Map に無い id は物理削除済み**として扱う。
   */
  contents: ReadonlyMap<number, RankingContentRow>;
  scope: AccessScope;
}

export interface RankedContent extends SessionUsage {
  /** rootContentId。ドリルダウン先の作品 id でもある */
  contentId: number;
  title: string;
  contentTypeId: string;
}

export interface SessionRanking {
  /** タイトルを出してよい行のみ。並べ替えは metric で変わるので呼び出し側の責務 */
  contents: RankedContent[];
  /** 名前を出せない分（物理削除・論理削除）の合算。1 行に畳む */
  deleted: SessionUsage & { contents: number };
}

/**
 * 作品軸へタイトルを付けて一覧にする。**視聴制限が掛かる唯一の関数**。
 *
 * - 論理削除（`deletedAt != null`）: 合計には残っているがタイトルは出さない
 * - 物理削除（Map に無い）: ドリルダウン先が 404 になるので「削除済み作品」1 行へ畳む
 */
export function buildSessionRanking(
  stats: readonly SessionContentStat[],
  visibility: SessionVisibility
): SessionRanking {
  const { contents, scope } = visibility;
  const ranked: RankedContent[] = [];
  const deleted = { ...emptySessionUsage(), contents: 0 };

  for (const stat of stats) {
    const live = stat.rootContentId === null ? undefined : contents.get(stat.rootContentId);
    // **三項で明示分岐する**。`live?.maturityRatingId ?? stat.maturityRatingSnapshot` と
    // 書くと、レーティング未設定の現存作品でスナップショットへ落ちる。逆に
    // `?? null` で潰すと物理削除された R18 が「未設定」に化けて allowUnrated=true の
    // ユーザーへ素通りする
    const rating = live ? live.maturityRatingId : stat.maturityRatingSnapshot;
    if (!isContentVisible(scope, rating)) continue;

    if (!live || live.deletedAt !== null) {
      addUsage(deleted, stat);
      deleted.contents++;
      continue;
    }
    ranked.push({
      ...copyUsage(stat),
      contentId: live.id,
      title: live.title,
      contentTypeId: live.contentTypeId
    });
  }
  return { contents: ranked, deleted };
}

/**
 * 作家軸・タグ軸。作品の消費量を所属グループへ配る。
 *
 * 入力は {@link buildSessionRanking} が視聴制限を通した行なので、作家名・タグ名の一覧にも
 * 制限がそのまま効く。1 作品が複数グループに属する場合は**それぞれに全量を足す**ため、
 * グループの合計は総計と一致しない（作家別シェアの定義として意図的）。
 */
export function foldSessionsByGroup(
  rows: readonly RankedContent[],
  groupIdsByContentId: ReadonlyMap<number, readonly number[]>
): Map<number, SessionUsage> {
  const acc = new Map<number, SessionUsage>();
  for (const row of rows) {
    const groupIds = groupIdsByContentId.get(row.contentId);
    if (!groupIds) continue;
    for (const groupId of groupIds) {
      let usage = acc.get(groupId);
      if (!usage) {
        usage = emptySessionUsage();
        acc.set(groupId, usage);
      }
      addUsage(usage, row);
    }
  }
  return acc;
}
