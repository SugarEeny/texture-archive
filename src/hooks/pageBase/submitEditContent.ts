import { invalidateCache } from '../useContentsCache';
import { fetchPreviewBlob } from './fetchPreviewBlob';
import type { EnqueueParams, KeepEntry } from '../../contexts/UploadQueueContext';
import { apiFetch } from '../../services/apiFetch';
import type { BeforeEnqueue } from '../addForm/submitContent';

interface SubmitEditContentParams {
  contentId: number;
  body: Record<string, unknown>;
  thumbnailFile: File | null;
  thumbnailPreview: string;
  thumbnailPageRef?: number | null;
  /** 動画フレーム指定サムネ（fileIndex + ms）。pageRef より低優先。 */
  thumbnailFrameRef?: { fileIndex: number; ms: number } | null;
  /** 元のサムネイルを削除した（新しいサムネの指定が無いときだけ効く） */
  thumbnailCleared?: boolean;
  deletedVariantIds: number[];
  allNewFileSlots: {
    id: string;
    files: File[];
    label: string | null;
    type?: 'main' | 'variant';
    contentTypeId?: string;
    existingContentId?: number;
    thumbnailFile?: File | null;
  }[];
  contentTitle: string;
  contentTypeId: string | null;
  variantThumbnailChanges?: Array<{
    variantId: number;
    thumbnailFile: File | null;
    page?: number;
    frame?: { fileIndex: number; ms: number };
  }>;
  /** slot_0 の keep マニフェスト（ページ削除時のみ非 null） */
  slot0Keep?: KeepEntry[] | null;
  /** 既存バリアントの slotId → keep マニフェスト（ページ削除 / APPEND 時） */
  variantKeepBySlotId?: Record<string, KeepEntry[]>;
  enqueueUpload: (params: EnqueueParams) => void;
  /**
   * 差分作品の削除の後・enqueue の前に待つ（記事の保存。finalize より先に行が要る）。
   * 新しいファイルも keep も無くても呼ぶ。例外は捕まえない（enqueue・afterSave・navigate は行われず、
   * 呼び出し側の ErrorBanner へ）。PUT が失敗したときは呼ばない
   */
  beforeEnqueue?: BeforeEnqueue;
  /**
   * 保存後の副作用（採録の attach → 記事）。navigate の**前**に待つ。失敗は throw して呼び出し側の
   * ErrorBanner へ（作品は保存済みなので、詳細へ飛ばずに文言を残す）
   */
  afterSave?: (contentId: number) => Promise<void>;
  navigate: (path: string) => void;
}

export async function submitEditContent(p: SubmitEditContentParams): Promise<void> {
  const res = await apiFetch(`/api/contents/${p.contentId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(p.body)
  });
  if (!res.ok) {
    // サーバーの拒否理由（作品形式のロック・アップロード中など）を ErrorBanner まで届ける
    const err = await Promise.resolve()
      .then(() => res.json())
      .catch(() => ({}));
    throw new Error((err as { error?: string }).error || '更新に失敗しました');
  }

  if (p.thumbnailPageRef != null) {
    await fetch(`/api/contents/${p.contentId}/thumbnail/from-page`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ page: p.thumbnailPageRef })
    });
  } else if (p.thumbnailFrameRef != null) {
    await fetch(`/api/contents/${p.contentId}/thumbnail/from-frame`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(p.thumbnailFrameRef)
    });
  } else if (p.thumbnailFile) {
    const blob = await fetchPreviewBlob(p.thumbnailPreview);
    if (blob) {
      await fetch(`/api/contents/${p.contentId}/thumbnail`, { method: 'POST', body: blob });
    }
  } else if (p.thumbnailCleared) {
    await apiFetch(`/api/contents/${p.contentId}/thumbnail`, { method: 'DELETE' });
  }

  for (const { variantId, thumbnailFile: vtf, page, frame } of p.variantThumbnailChanges ?? []) {
    if (page != null) {
      await fetch(`/api/contents/${variantId}/thumbnail/from-page`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ page })
      });
    } else if (frame != null) {
      await fetch(`/api/contents/${variantId}/thumbnail/from-frame`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(frame)
      });
    } else if (vtf) {
      await fetch(`/api/contents/${variantId}/thumbnail`, { method: 'POST', body: vtf });
    } else if (vtf === null) {
      // 既存バリアントの thumbnailFile: null は「削除」（clearedThumbnailPatch）
      await apiFetch(`/api/contents/${variantId}/thumbnail`, { method: 'DELETE' });
    }
  }

  for (const variantId of p.deletedVariantIds) {
    await apiFetch(`/api/contents/${variantId}/permanent`, { method: 'DELETE' });
  }

  await p.beforeEnqueue?.({ contentId: p.contentId });

  const hasNewFiles = p.allNewFileSlots.some((s) => s.files.length > 0);
  const hasVariantKeep =
    p.variantKeepBySlotId != null && Object.keys(p.variantKeepBySlotId).length > 0;
  if (hasNewFiles || p.slot0Keep != null || hasVariantKeep) {
    p.enqueueUpload({
      contentId: p.contentId,
      contentTitle: p.contentTitle,
      fileSlots: p.allNewFileSlots.map((s) => ({
        id: s.id,
        type: (s.type ?? 'main') as 'main' | 'variant',
        files: s.files,
        label: s.label ?? '',
        contentTypeId: s.contentTypeId ?? '',
        existingContentId: s.existingContentId,
        thumbnailFile: s.thumbnailFile,
        keep: s.id === 'main' ? undefined : p.variantKeepBySlotId?.[s.id]
      })),
      contentTypeId: p.contentTypeId,
      mode: 'edit',
      slot0Keep: p.slot0Keep
    });
  }

  await p.afterSave?.(p.contentId);

  invalidateCache();
  p.navigate(`/contents/${p.contentId}`);
}
