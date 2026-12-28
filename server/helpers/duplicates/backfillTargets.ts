import { FINGERPRINT_VERSION } from './duplicateConstants';
import type { FingerprintKind } from './blockIndex';
import { fingerprintKindFor } from '../fingerprint/fingerprintKind';
import type { PrismaClient } from '../prismaClient';

/**
 * 指紋の追いかけ計算の母集団を決める。**CLI と画面からの走査で同じものを使う。**
 *
 * 母集団は重複スキャン（`loadScanInputs`）と揃える。片方にしか居ない作品を
 * 計算しても候補には出てこないし、逆に計算しない作品は永久に「未計算」として
 * 数え続けることになる。除外の理由:
 *
 * - `deletedAt`           ゴミ箱の作品は候補にならない
 * - `parentContentId`     バリアントの子。finalize も親にしか指紋を作らない
 * - `fileSourceContentId` 実体を借りている作品。既に整理済みで実体も持たない
 * - `path`                finalize 前。実体がまだ置かれていないので計算しようがない
 *
 * とくに `path` を外さないと、アップロードが完了しなかった作品が
 * 「未計算 N 件」に永久に残り、押しても減らないバッジになる。
 */

/** 安い順。速いものから終わらせると、早い段階で重複候補が出始める */
export const BACKFILL_KIND_ORDER: readonly FingerprintKind[] = ['image', 'audio', 'video'];

export interface BackfillCandidate {
  id: number;
  title: string;
  contentTypeId: string;
}

export interface BackfillTarget {
  id: number;
  title: string;
  kind: FingerprintKind;
}

export type BackfillCountsByKind = Record<FingerprintKind, number>;

/**
 * 未計算（または版が古い）作品を DB から読む。
 *
 * Prisma の `not` は NULL 行を落とすので、未計算の行は OR で明示的に拾う。
 */
export async function loadBackfillCandidates(
  db: PrismaClient,
  options: { force?: boolean } = {}
): Promise<BackfillCandidate[]> {
  const alive = {
    deletedAt: null,
    parentContentId: null,
    fileSourceContentId: null,
    path: { not: null }
  };
  const stale = [{ fingerprintVersion: null }, { fingerprintVersion: { lt: FINGERPRINT_VERSION } }];

  return db.content.findMany({
    where: options.force === true ? alive : { ...alive, OR: stale },
    select: { id: true, title: true, contentTypeId: true },
    orderBy: { id: 'asc' }
  });
}

/**
 * 候補を種別で分類し、処理順に並べる。
 *
 * 指紋を取れない種別（ゲーム・小説）はここで落とす。落とさないと
 * 「押しても減らない件数」になる（`persistFingerprints` は版だけ立てて戻る）。
 */
export function selectBackfillTargets(
  candidates: readonly BackfillCandidate[],
  options: { kinds?: readonly FingerprintKind[]; limit?: number } = {}
): BackfillTarget[] {
  const allowed = new Set(options.kinds ?? BACKFILL_KIND_ORDER);
  const byKind = new Map<FingerprintKind, BackfillTarget[]>();

  for (const c of candidates) {
    const kind = fingerprintKindFor(c.contentTypeId);
    if (kind === null || !allowed.has(kind)) continue;
    const list = byKind.get(kind) ?? [];
    list.push({ id: c.id, title: c.title, kind });
    byKind.set(kind, list);
  }

  const ordered = BACKFILL_KIND_ORDER.flatMap((kind) => byKind.get(kind) ?? []);
  return options.limit === undefined ? ordered : ordered.slice(0, options.limit);
}

/** 種別ごとの件数。画面の「未計算の内訳」に出す */
export function countByKind(targets: readonly BackfillTarget[]): BackfillCountsByKind {
  const counts: BackfillCountsByKind = { image: 0, video: 0, audio: 0 };
  for (const t of targets) counts[t.kind]++;
  return counts;
}
