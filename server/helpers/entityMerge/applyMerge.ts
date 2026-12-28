/**
 * クリエイター・出版社（サークル）・シリーズの統合の実行。
 *
 * **順序が本質**（計画 D5）: ①参照付け替え ②別名付け替え ③アイコン引き継ぎ
 * ④ from を DELETE ⑤ keepName='from' なら to の名前を差し替え ⑥消えた名前を
 * to の別名に加え、正の名前と同じになった別名行を削除する。
 *
 * ①②を④より前にやるのは、Content.seriesId 等の SetNull FK・別名テーブルの Cascade FK が
 * from の削除で黙って外れる/消えるため（tags の統合と同じ罠。docs/lessons.md 参照）。
 * ⑤を④の後ろにするのは、name の unique 制約が from と衝突するのを避けるため
 * （前例: `server/helpers/duplicates/applyMerge.ts`）。
 *
 * 検証・件数の算出は `previewMerge` をトランザクション内から呼び直して取る
 * （下見と実行が別の計算をしてズレるのを防ぐ）。
 */
import type { PrismaClient } from '../prismaClient';
import { invalidateStatsCache } from '../stats/statsCache';
import { getEntityMergeKindOps } from './kinds';
import { resolveKeptAliasNames } from './mergePlan';
import { previewMerge } from './previewMerge';
import type { EntityMergeInput, EntityMergeKind, EntityMergePreview } from './types';

export async function applyMerge(
  db: PrismaClient,
  kind: EntityMergeKind,
  input: EntityMergeInput
): Promise<EntityMergePreview> {
  const ops = getEntityMergeKindOps(kind);

  const result = await db.$transaction(
    async (tx) => {
      const preview = await previewMerge(tx, kind, input);

      await ops.moveRefs(tx, input.fromId, input.toId);
      await ops.moveAliases(tx, input.fromId, input.toId);
      await ops.adoptIcon(tx, input.fromId, input.toId);
      await ops.delete(tx, input.fromId);

      if (input.keepName === 'from') {
        await ops.rename(tx, input.toId, preview.finalName);
      }

      const aliasNames = resolveKeptAliasNames(preview.newAliases, preview.finalName);
      await ops.addAliases(tx, input.toId, preview.finalName, aliasNames);

      return preview;
    },
    // 既定の5秒では件数の多い統合に足りない。tags/remap.ts と同じ値（better-sqlite3
    // アダプタでも効くことを実測済み）
    { timeout: 120_000, maxWait: 15_000 }
  );

  // 統計は固定キーで全ユーザー共有のため、tx の外で捨てる（長時間 I/O を tx 内に持たない）
  invalidateStatsCache('library');
  invalidateStatsCache('money');

  return result;
}
