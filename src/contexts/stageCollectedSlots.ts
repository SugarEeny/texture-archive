// 採録に添えられた作品ファイル（束）を、ジョブの staging スロットへ置く。
// `UploadQueueProvider` の processJob が TUS / plain アップロードより前に1回だけ呼ぶ
// （大きな手元ファイルを送り始める前に「束が入れ替わった」409 を検出するため）。

import type { UploadJob } from './uploadQueueJobs';
import type { InboxFilesApi } from '../services/api/inboxFilesApi';
// 純関数のみ（finalize と同じ規則で差分スロットの作品形式を解く。写さず import する）
import { resolveSlotContentTypeId } from '../../server/helpers/finalizeUtils';

export interface StageCollectedSlotsResult {
  /**
   * collectedFiles を持つスロットが1つ以上あり、その全てが「既に同じ作品へ取り込み済み」
   * だった。true のとき、呼び出し側は TUS / plain アップロードと finalize の両方を
   * 飛ばしてよい（リロード後の再開でサーバー側は既に finalize まで終えていることがある）。
   * collectedFiles を持つスロットが無いジョブでは常に false
   */
  alreadyImported: boolean;
}

/** `stageCollectedFiles` だけを使う（テストで api 全体を用意しなくて済むように絞る） */
type StageApi = Pick<InboxFilesApi, 'stageCollectedFiles'>;

/**
 * ジョブの fileSlots のうち `collectedFiles` を持つスロットごとに `stageCollectedFiles` を呼ぶ。
 * slotIndex は `fileSlots` 配列内の位置そのもの（TUS の meta.slotIndex / finalize の
 * `buildSlotsPayload` と同じ数え方 — 実ファイルのスロットも含めて数える）。
 *
 * 束は基本的にサーバー側で1件ずつ独立した staging ディレクトリ操作を伴うため、
 * 複数束が同じジョブに混ざる稀なケースでも直列に呼ぶ（並列化してもメリットが薄い）。
 */
export async function stageCollectedSlots(
  api: StageApi,
  job: Pick<UploadJob, 'contentId' | 'fileSlots'> & Partial<Pick<UploadJob, 'contentTypeId'>>
): Promise<StageCollectedSlotsResult> {
  let sawAny = false;
  let allImported = true;

  for (const [slotIndex, slot] of job.fileSlots.entries()) {
    const { collectedFiles } = slot;
    if (!collectedFiles) continue;
    sawAny = true;

    // 差分スロットには、スロット自身の作品形式（無ければ本体）を送る。サーバーは束の kind を
    // 本体ではなくこの値と照合する（本体が画像・差分が音声でも置ける）。本体スロットには付けない
    const contentTypeId =
      slotIndex === 0
        ? undefined
        : resolveSlotContentTypeId(slotIndex, slot.contentTypeId, job.contentTypeId ?? undefined);
    const result = await api.stageCollectedFiles(collectedFiles.collectedId, {
      setId: collectedFiles.setId,
      contentId: job.contentId,
      slotIndex,
      ...(contentTypeId ? { contentTypeId } : {})
    });
    if (!result.alreadyImported) allImported = false;
  }

  return { alreadyImported: sawAny && allImported };
}
