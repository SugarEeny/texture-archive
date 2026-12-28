import { withMaturity, type AccessScope } from '../contentScope';
import type { PrismaClient } from '../prismaClient';
import type { FingerprintKind, FingerprintRow } from './blockIndex';

/**
 * 重複スキャンの入力を DB から読む。
 *
 * 除外の判断はすべてここに集める。母集団の作り方を 1 か所に閉じ込めておくと、
 * 「なぜこの作品が候補に出ないのか」を追うときに見る場所が 1 つで済む。
 */

export interface WorkBrief {
  contentTypeId: string;
  platformId: number | null;
}

export interface ScanInputs {
  works: Map<number, WorkBrief>;
  fingerprints: FingerprintRow[];
  /** 引数の順序を問わずに判定できる */
  isDismissed: (a: number, b: number) => boolean;
}

const isFingerprintKind = (k: string): k is FingerprintKind =>
  k === 'image' || k === 'video' || k === 'audio';

export async function loadScanInputs(db: PrismaClient, scope: AccessScope): Promise<ScanInputs> {
  const rows = await db.content.findMany({
    // 母集団の絞り込みでほとんどの除外を済ませる:
    //   deletedAt        ゴミ箱の作品は対象外
    //   parentContentId  バリアントの子は既に関係が宣言されている
    //   fileSourceContentId  実体を借りている作品は既に整理済み
    // 親子・兄弟バリアント同士のペアはこの絞り込みで構造的に発生しなくなる
    where: withMaturity(
      { deletedAt: null, parentContentId: null, fileSourceContentId: null },
      scope
    ),
    select: { id: true, contentTypeId: true, platformId: true }
  });
  const works = new Map<number, WorkBrief>(
    rows.map((r) => [r.id, { contentTypeId: r.contentTypeId, platformId: r.platformId }])
  );

  const [fpRows, dismissals] = await Promise.all([
    // contentId の IN 句で絞らない。母集団が数万件になると SQLite の変数上限に
    // 当たるため、全件読んでから母集団に無いものを落とす。指紋は 1 作品あたり
    // 最大 32 行しかないので、全件でも数万〜数十万行に収まる
    db.contentFingerprint.findMany({
      select: { contentId: true, kind: true, ordinal: true, hash: true }
    }),
    db.duplicateDismissal.findMany({ select: { contentIdA: true, contentIdB: true } })
  ]);

  const fingerprints: FingerprintRow[] = [];
  for (const f of fpRows) {
    if (!works.has(f.contentId)) continue;
    if (!isFingerprintKind(f.kind)) continue; // 未知の種別は黙って捨てる
    fingerprints.push({ contentId: f.contentId, kind: f.kind, ordinal: f.ordinal, hash: f.hash });
  }

  const dismissed = new Set(dismissals.map((d) => `${d.contentIdA}:${d.contentIdB}`));
  return {
    works,
    fingerprints,
    isDismissed: (a, b) => dismissed.has(a < b ? `${a}:${b}` : `${b}:${a}`)
  };
}
