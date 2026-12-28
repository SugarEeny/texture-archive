/**
 * 閲覧セッション集計の読み出し口。ルートはここだけを呼ぶ。
 *
 * 集計そのものは `aggregateSessions.ts`（SQL 側で畳む）。本モジュールの役目は 2 つで、
 *   ① 時間軸・作品軸・突合用の蔵書行を 1 回のキャッシュ単位にまとめる
 *   ② **視聴制限を掛ける前の値だけ**をキャッシュへ載せる
 * ②が要点で、制限はユーザーごとに違うため、絞り込み済みの結果を共有キャッシュに置くと
 * 別のユーザーへそのまま返ってしまう。`buildSessionRanking` はルート側でリクエストごとに呼ぶ。
 */
import type { PrismaClient } from '../prismaClient';
import {
  aggregateSessionActivity,
  aggregateSessionsByContent,
  type RankingContentRow,
  type SessionActivity,
  type SessionAggregateOptions,
  type SessionAxis,
  type SessionContentStat
} from './aggregateSessions';
import { buildStatsCacheKey, getCachedStat } from './statsCache';

/** 期間・キャッシュキーの共通部分。`routes/stats/params.ts` の StatsQuery がそのまま渡せる形 */
export interface StatsSnapshotRequest {
  userId: string | null;
  from: Date;
  to: Date;
  keyParts: (string | number | null)[];
  /** 粒度に依存しない集計のキー（granularity を含まない） */
  baseKeyParts: (string | number | null)[];
  force: boolean;
}

export interface SessionSnapshot {
  activity: SessionActivity;
  /** 作品軸。タイトルは付いていない（視聴制限を掛ける前の値） */
  contentStats: SessionContentStat[];
  /** rootContentId → 現存する作品行。**Map に無い id は物理削除済み** */
  contents: Map<number, RankingContentRow>;
}

/**
 * 作品軸とタイトル突合。**granularity に依存しないので別キャッシュに分ける。**
 * 同じキーに入れると、統計ページが日別・時間帯・曜日×時間帯の3粒度を引くたびに
 * `groupBy` 2本 + `content.findMany` が3セット走る（better-sqlite3 は同期実行なので、
 * その間ページ画像も HLS セグメントも配信できない）。ランキングもこちらだけを使う。
 */
export function loadSessionContentStats(
  db: PrismaClient,
  req: StatsSnapshotRequest,
  opt: SessionAggregateOptions
): Promise<Pick<SessionSnapshot, 'contentStats' | 'contents'>> {
  return getCachedStat(
    buildStatsCacheKey('sessionContents', req.baseKeyParts),
    async () => {
      const period = { from: req.from, to: req.to, userId: req.userId };
      const contentStats = await aggregateSessionsByContent(db, period, opt);
      return { contentStats, contents: await loadContents(db, contentStats) };
    },
    { force: req.force }
  );
}

export function loadSessionSnapshot(
  db: PrismaClient,
  req: StatsSnapshotRequest & { granularity: SessionAxis },
  opt: SessionAggregateOptions
): Promise<SessionSnapshot> {
  const activityPromise = getCachedStat(
    buildStatsCacheKey('sessions', req.keyParts),
    () => {
      const period = { from: req.from, to: req.to, userId: req.userId };
      return aggregateSessionActivity(db, period, req.granularity, opt);
    },
    { force: req.force }
  );
  // 粒度依存（時間軸）と粒度非依存（作品軸）は互いに依存しないので並列で引く
  return Promise.all([activityPromise, loadSessionContentStats(db, req, opt)]).then(
    ([activity, rest]) => ({ activity, ...rest })
  );
}

/**
 * ランキングでタイトルを出すための突合行。閲覧された作品だけを引くので
 * 蔵書全体ではなく「期間内に開かれた作品数」で頭打ちになる。
 */
async function loadContents(
  db: PrismaClient,
  stats: readonly SessionContentStat[]
): Promise<Map<number, RankingContentRow>> {
  const ids: number[] = [];
  for (const stat of stats) {
    if (stat.rootContentId !== null) ids.push(stat.rootContentId);
  }
  if (ids.length === 0) return new Map();

  // 論理削除済みも引く（合計には残すがタイトルは出さない、の判定に deletedAt が要る）
  const rows = await db.content.findMany({
    where: { id: { in: ids } },
    select: { id: true, title: true, contentTypeId: true, deletedAt: true, maturityRatingId: true }
  });
  return new Map(rows.map((row) => [row.id, row]));
}
