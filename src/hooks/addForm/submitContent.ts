import { api, CreatePriceRecordInput } from '../../services/api';
import type { FileSlot } from '../../utils/fileUtils';
import { slotHasContent } from '../../utils/fileSlotContent';
import type { useUploadQueue } from '../useUploadQueue';
import { invalidateCache } from '../useContentsCache';
import { apiFetch } from '../../services/apiFetch';

/**
 * 作品の作成後・アップロードの enqueue の直前に走らせる処理（記事の保存など）。
 * 記事は finalize より先に行が存在する必要があるのでここで保存する。
 * 例外を投げたら submit のエラーとして扱われ、enqueue は行われない
 */
export type BeforeEnqueue = (ctx: { contentId: number }) => Promise<unknown> | unknown;

interface SubmitParams {
  /** Content POST body (title/score/...+ purchase/subscription/socialMedia 含む) */
  body: Record<string, unknown>;
  thumbnailBlob?: Blob | null;
  priceInputs?: CreatePriceRecordInput[];
  fileSlots: FileSlot[];
  contentTitle: string;
  contentTypeId: string | null;
  enqueueUpload: ReturnType<typeof useUploadQueue>['enqueueUpload'];
  /** 未登録なら何もしない。ファイルが無くても呼ぶ */
  beforeEnqueue?: BeforeEnqueue;
}

export type SubmitContentResult = { success: true; id: number } | { success: false; error: string };

/**
 * Content 作成の共通後半部分:
 * POST → サムネアップ → priceRecord 作成 → beforeEnqueue → enqueueUpload（中身があるときだけ）→ invalidateCache
 */
export async function submitContent(params: SubmitParams): Promise<SubmitContentResult> {
  const {
    body,
    thumbnailBlob,
    priceInputs,
    fileSlots,
    contentTitle,
    contentTypeId,
    enqueueUpload,
    beforeEnqueue
  } = params;

  const response = await apiFetch('/api/contents', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

  type CreateContentResponse = { success: true; id: number } | { success: false; error?: string };
  const result = (await response.json()) as CreateContentResponse;
  if (!result.success) {
    return { success: false, error: result.error || '作成に失敗しました' };
  }

  if (thumbnailBlob) {
    await fetch(`/api/contents/${result.id}/thumbnail`, {
      method: 'POST',
      body: thumbnailBlob
    });
  }

  if (priceInputs?.length) {
    for (const input of priceInputs) {
      await api.createPriceRecord(result.id, input);
    }
  }

  // 記事の行は finalize より先に要る。ファイルが無くても保存する
  await beforeEnqueue?.({ contentId: result.id });

  // 送るものが無い（記事だけの採録など）ときは積まない。積むと中身の無い finalize が走る
  if (fileSlots.some(slotHasContent)) {
    enqueueUpload({
      contentId: result.id,
      contentTitle,
      fileSlots,
      contentTypeId,
      mode: 'create'
    });
  }

  invalidateCache();
  return { success: true, id: result.id };
}
