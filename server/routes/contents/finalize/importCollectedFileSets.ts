import type { PrismaClient } from '../../../helpers/prismaClient';
import { logger } from '../../../helpers/logger';
import type { StagedFileSetEntry } from '../../../helpers/inbox/files/stageFileSet';
import { rewriteCollectedArticlesRefs } from '../../../helpers/contentArticle/collectedArticleRefs';
import { removeFileSetDir } from '../../../helpers/inbox/files/fileSetDisk';
import { applyCollectedOriginalNames } from '../../../helpers/inbox/files/originalNames';

/**
 * finalize が「通常経路」で処理した slot と、それを引き取った作品（本体 or 新規バリアント）の対応。
 * slot_0 は本体の `contentId`、バリアントスロットは `processVariantSlot` が作った `childId`。
 * keep リビルド・既存バリアント in-place リビルドを通った slot はここに現れない
 * （束が「置いたそのままの形」で作品になったとは言えないため、取り込み済みにしない）。
 */
export interface StagedSlotOwner {
  slotIndex: number;
  contentId: number;
}

/**
 * finalize が丸ごと成功した後、C5（`stageFileSet`）が残した印のうち「通常経路で処理された
 * slot」に対応する束だけを取り込み済みにし、採録側の置き場（`data/.inbox/files/<setId>/`）を片付ける。
 *
 * 戻り値は印を付けた束の数（採録の件数が動いたかの判定に使う）。
 *
 * ## 呼び出し前提
 * `marker` は finalize 冒頭・**staging が丸ごと消される前**に読んでおいたもの
 * （印ファイル自体が `.staging/<contentId>/collected-file-sets.json` にあり、staging と
 * 運命を共にするため）。`ownedSlots` はループを回しながら「通常経路」を通った slot だけを
 * 集めたもの。
 *
 * ## 失敗しても finalize は成功させる
 * 束の後始末は finalize の登録そのものとは独立した後片付け。1 件ずつ try/catch し、
 * 失敗は warn にとどめて残りの処理を続ける（`computeDiffGroupsAfterFinalize` と同じ方針）。
 *
 * ## 条件付き UPDATE で二重取り込みを防ぐ
 * `state: 'complete', importedAt: null` を where に含めることで、既に別経路で取り込み済みに
 * なっていた場合（起こり得ないはずだが）や束が入れ替わっていた場合に上書きしない。
 * 更新できた（1 件）ときだけ後片付け（置き場の削除・記事の書き換え）へ進む — 更新できなければ
 * 何も壊さず何もしない。記事の書き換えは全部の印を付け終えてから採録ごとに 1 回だけ（下記）。
 */
export async function markCollectedFileSetsImported(
  db: PrismaClient,
  dataDir: string,
  marker: StagedFileSetEntry[],
  ownedSlots: StagedSlotOwner[]
): Promise<number> {
  if (marker.length === 0 || ownedSlots.length === 0) return 0;

  const contentIdBySlot = new Map(ownedSlots.map((o) => [o.slotIndex, o.contentId]));

  // ① 印付け（束ごと。失敗は warn で続ける）。成功した束だけを後段へ渡す
  const marked = (
    await Promise.all(
      marker.map(async (entry): Promise<StagedFileSetEntry | null> => {
        const contentId = contentIdBySlot.get(entry.slotIndex);
        // keep リビルド等「通常経路」を通らなかった slot の印は対象外（何もしない）
        if (contentId === undefined) return null;
        try {
          const updated = await db.collectedFileSet.updateMany({
            where: {
              id: entry.setId,
              collectedId: entry.collectedId,
              state: 'complete',
              importedAt: null
            },
            data: { importedAt: new Date(), importedContentId: contentId }
          });
          return updated.count > 0 ? entry : null;
        } catch (err) {
          logger.warn('finalize', 'Failed to mark a file set as imported', {
            setId: entry.setId,
            collectedId: entry.collectedId,
            contentId,
            err
          });
          return null;
        }
      })
    )
  ).filter((entry): entry is StagedFileSetEntry => entry !== null);

  // ② 後片付け 3 つ（記事の書き換え・置き場の片付け・元の名前の適用）は互いに独立（片方の失敗でもう片方を飛ばさない）。
  // 記事の書き換えは **全部の印を付け終えてから、採録ごとに 1 回だけ**。束が複数（本体 + 差分）
  // あっても束ごとに回すと、同じ本文を読んだ 2 本が条件付き更新（where: body = 旧本文）で
  // 競合して片方が負け、その束への参照が書き換わらずに残る
  const collectedIds = [...new Set(marked.map((entry) => entry.collectedId))];
  await Promise.all([
    ...collectedIds.map((collectedId) => rewriteArticleRefs(db, dataDir, collectedId)),
    ...marked.map((entry) => removeSetDir(dataDir, entry)),
    ...marked.map((entry) => applyOriginalNames(db, entry, contentIdBySlot.get(entry.slotIndex)))
  ]);
  return marked.length;
}

/**
 * 同じ採録から作られた記事の参照（`ta:images/n`）をページ参照へ書き換える。
 *
 * **順序は「自分の書き込み（importedAt）→ 相手（記事）を読む」**。記事の作成側は
 * 「記事の create → 束を読む」なので、どちらが先に走っても、後に読んだ側が必ず相手の書き込みを
 * 見る（両方が相手を見逃すことは無い）。書き換えは冪等なので、両方が見ても害は無い。
 */
async function rewriteArticleRefs(
  db: PrismaClient,
  dataDir: string,
  collectedId: number
): Promise<void> {
  try {
    await rewriteCollectedArticlesRefs(db, dataDir, collectedId);
  } catch (err) {
    logger.warn('finalize', 'Failed to rewrite references in a collected article', {
      collectedId,
      err
    });
  }
}

/** 束の元のファイル名を、取り込んだ作品の ContentFile へ写す。失敗は warn だけ */
async function applyOriginalNames(
  db: PrismaClient,
  entry: StagedFileSetEntry,
  contentId: number | undefined
): Promise<void> {
  if (contentId === undefined) return;
  try {
    await applyCollectedOriginalNames(db, entry.setId, contentId);
  } catch (err) {
    logger.warn('finalize', 'Failed to apply the original file names', {
      setId: entry.setId,
      collectedId: entry.collectedId,
      contentId,
      err
    });
  }
}

async function removeSetDir(dataDir: string, entry: StagedFileSetEntry): Promise<void> {
  try {
    await removeFileSetDir(dataDir, entry.setId);
  } catch (err) {
    logger.warn('finalize', 'Failed to clean up a file set', {
      setId: entry.setId,
      collectedId: entry.collectedId,
      err
    });
  }
}
