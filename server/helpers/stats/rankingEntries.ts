/**
 * ランキング 1 行の組み立て。指標が違っても UI が同じ表で並べられるよう、
 * **`{ contentId, title, contentTypeId, value }` の形に揃える**（補助表示ぶんだけ追加で載せる）。
 *
 * 可視性の約束は集計層と同じ:
 *   - 視聴制限で見えない作品は**一覧から丸ごと落とす**（件数にも残さない。数だけでも
 *     「制限作品が存在する」が漏れるため）
 *   - 論理削除・物理削除された作品は**タイトルを出さず** `hidden` に合算する
 *     （合計からは落とさない ＝ 「合計は全体値」を保つ）
 */
import { isContentVisible, type AccessScope } from '../contentScope';
import type { SessionRanking } from './aggregateSessions';
import type { CostPerHourEntry } from './aggregateMoney';
import type { LibrarySnapshot } from './loadLibraryStats';
import type { MoneySnapshot } from './loadMoneyStats';

export interface RankingEntry {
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

export interface RankingResult {
  entries: RankingEntry[];
  /** 名前を出せない分（削除済み）の合算 */
  hidden: { contents: number; value: number };
  order: 'asc' | 'desc';
}

/** image は 1 ファイル = 1 ページで length を持たないため、ページ数をファイル数で数える */
const PAGES_FROM_FILE_COUNT = 'image';

function byValueDesc(a: RankingEntry, b: RankingEntry): number {
  return b.value - a.value || a.contentId - b.contentId;
}

/** 閲覧時間 / 閲覧回数。視聴制限と削除の判定は `buildSessionRanking` が済ませている */
export function rankBySession(ranking: SessionRanking, metric: 'time' | 'count'): RankingResult {
  const pick = (usage: { activeMs: number; countedSessions: number }): number =>
    metric === 'time' ? usage.activeMs : usage.countedSessions;
  const entries = ranking.contents.map((row) => ({
    contentId: row.contentId,
    title: row.title,
    contentTypeId: row.contentTypeId,
    value: pick(row),
    activeMs: row.activeMs,
    sessions: row.countedSessions
  }));
  return {
    entries: entries.sort(byValueDesc),
    hidden: { contents: ranking.deleted.contents, value: pick(ranking.deleted) },
    order: 'desc'
  };
}

/**
 * 容量 / 長さ。**容量はバリアントを本体へ寄せ、長さは本体のみ**にする
 * （`aggregateLibrary` の「作品数と長さは本体のみ・容量はバリアント込み」と同じ規則）。
 */
export function rankByLibrary(
  snapshot: LibrarySnapshot,
  scope: AccessScope,
  metric: 'bytes' | 'size'
): RankingResult {
  const bytesByRoot = new Map<number, number>();
  for (const row of snapshot.rows) {
    // ゴミ箱のバリアントは本体の容量に足さない（`aggregateLibrary` は論理削除を全ての
    // 集計から外すので、足すと種別内訳の合計とランキングの合計が食い違う）。
    // 本体側は自分の容量が要る（名前を伏せて hidden へ積むため）ので落とさない
    if (row.parentContentId !== null && row.deletedAt !== null) continue;
    const bytes = snapshot.fileStats.get(row.id)?.bytes ?? 0;
    if (bytes === 0) continue;
    const rootId = row.parentContentId ?? row.id;
    bytesByRoot.set(rootId, (bytesByRoot.get(rootId) ?? 0) + bytes);
  }

  const entries: RankingEntry[] = [];
  const hidden = { contents: 0, value: 0 };
  for (const row of snapshot.rows) {
    if (row.parentContentId !== null) continue;
    if (!isContentVisible(scope, row.maturityRatingId)) continue;
    const stat = snapshot.fileStats.get(row.id);
    const bytes = bytesByRoot.get(row.id) ?? 0;
    const length =
      row.contentTypeId === PAGES_FROM_FILE_COUNT ? (stat?.fileCount ?? 0) : (stat?.length ?? 0);
    const value = metric === 'bytes' ? bytes : length;
    if (row.deletedAt !== null) {
      hidden.contents++;
      hidden.value += value;
      continue;
    }
    entries.push({
      contentId: row.id,
      title: row.title,
      contentTypeId: row.contentTypeId,
      value,
      bytes,
      length
    });
  }
  return { entries: entries.sort(byValueDesc), hidden, order: 'desc' };
}

/** 取得価格。金額そのものを見せるので **admin 限定の経路からのみ**呼ぶこと */
export function rankByPrice(
  snapshot: MoneySnapshot,
  scope: AccessScope,
  paidByRoot: ReadonlyMap<number, number>,
  contentTypeById: ReadonlyMap<number, string>
): RankingResult {
  const entries: RankingEntry[] = [];
  const hidden = { contents: 0, value: 0 };
  for (const [rootId, amount] of paidByRoot) {
    const content = snapshot.contentById.get(rootId);
    if (content && !isContentVisible(scope, content.maturityRatingId)) continue;
    if (!content || content.deletedAt !== null) {
      hidden.contents++;
      hidden.value += amount;
      continue;
    }
    entries.push({
      contentId: rootId,
      title: content.title,
      contentTypeId: contentTypeById.get(rootId) ?? '',
      value: amount,
      amount
    });
  }
  return { entries: entries.sort(byValueDesc), hidden, order: 'desc' };
}

/**
 * 円/時間。**昇順**（コスパの良い順）で返す。`aggregateMoney` が既に視聴制限と削除、
 * 0 除算（未閲覧）を落としているので、ここでは形を揃えるだけ。
 */
export function rankByCostPerHour(
  costPerHour: readonly CostPerHourEntry[],
  contentTypeById: ReadonlyMap<number, string>
): RankingResult {
  return {
    entries: costPerHour.map((row) => ({
      contentId: row.contentId,
      title: row.title,
      contentTypeId: contentTypeById.get(row.contentId) ?? '',
      value: row.yenPerHour,
      amount: row.amount,
      viewedMs: row.viewedMs
    })),
    hidden: { contents: 0, value: 0 },
    order: 'asc'
  };
}
