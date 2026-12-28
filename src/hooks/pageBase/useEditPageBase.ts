import { useState, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useUploadQueue } from '../useUploadQueue';
import { useMasterData } from '../../contexts/useMasterData';
import { buildEditContentBody } from './buildEditContentBody';
import { runEditOpenConfirm } from './runEditOpenConfirm';
import { submitEditContent } from './submitEditContent';
import { waitForModalRewind } from '../../utils/modalHistoryStack';
import type { KeepEntry } from '../../contexts/UploadQueueContext';
import type { BeforeEnqueue } from '../addForm/submitContent';
import type { RelationChanges } from '../../../server/helpers/contentRelations/relationSchema';

interface EditFormBase {
  content: { id: number; thumbnailUrl?: string | null } | null | undefined;
  initialValues: { releaseDate: string } | null | undefined;
  title: string;
  score: number | null;
  contentTypeId: string;
  maturityRatingId: string;
  platformId: number | '';
  externalId: string;
  url: string;
  description: string;
  releaseDate: string;
  creators: { id: number | null; name: string; roleId: string }[];
  tags: { id: number | null; name: string; primaryParentTitle?: string | null }[];
  relations?: { changes?: RelationChanges };
  setIsSubmitting: (v: boolean) => void;
  setError: (msg: string | null) => void;
  setFormErrors: (fn: (prev: Record<string, string>) => Record<string, string>) => void;
}

interface EditSlotsBase {
  existingSlots: {
    id: string;
    kind: string;
    contentId?: number | null;
    label?: string | null;
    markedForDeletion?: boolean;
    contentTypeId?: string | null;
    maturityRatingId?: string | null;
    creators?: { id: number | null; name: string; roleId: string }[] | null;
    tags?: { id: number | null; name: string; primaryParentTitle?: string | null }[] | null;
  }[];
  allNewFileSlots: {
    id: string;
    files: File[];
    label: string | null;
    type?: 'main' | 'variant';
    contentTypeId?: string;
  }[];
  deletedVariantIds: number[];
  hasDeletedExistingFiles: boolean;
  selectedVariantFileSlot: unknown;
  setSelectedSlotId: (id: string) => void;
  variantThumbnailChanges?: Array<{ variantId: number; thumbnailFile: File | null }>;
}

interface UseEditPageBaseParams {
  form: EditFormBase;
  slots: EditSlotsBase;
  extraValidation: (form: EditFormBase) => { ok: true } | { ok: false; setError: () => void };
  buildPlatformSection: (form: EditFormBase) => Record<string, unknown>;
}

/** 保存後の副作用（採録の attach → 記事）。保存した作品の id を受け取る */
export type AfterSave = (contentId: number) => Promise<void>;

export function useEditPageBase({
  form,
  slots,
  extraValidation,
  buildPlatformSection
}: UseEditPageBaseParams) {
  const navigate = useNavigate();
  /**
   * 保存後の副作用の登録口。**一回きり**: 実行時に取り出して null にする
   * （続けて保存しても前の採録の鍵で attach しない）
   */
  const afterSaveRef = useRef<AfterSave | null>(null);
  const setAfterSave = useCallback((fn: AfterSave | null) => {
    afterSaveRef.current = fn;
  }, []);
  const runAfterSave = useCallback(async (contentId: number) => {
    const fn = afterSaveRef.current;
    afterSaveRef.current = null;
    if (fn) await fn(contentId);
  }, []);
  /**
   * enqueue の前に走らせる処理の登録口（記事の保存）。afterSave と違って**一回きりではない**
   * （Shell が最新の下書きを読む関数を一度登録する）。ref なので登録で再レンダーしない
   */
  const beforeEnqueueRef = useRef<BeforeEnqueue | null>(null);
  const setBeforeEnqueue = useCallback((fn: BeforeEnqueue | null) => {
    beforeEnqueueRef.current = fn;
  }, []);
  const runBeforeEnqueue = useCallback<BeforeEnqueue>(async (ctx) => {
    await beforeEnqueueRef.current?.(ctx);
  }, []);
  const { enqueueUpload } = useUploadQueue();
  const { refresh: refreshMasterData } = useMasterData();
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [thumbnailPreview, setThumbnailPreview] = useState(() => form.content?.thumbnailUrl ?? '');
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [thumbnailPageRef, setThumbnailPageRef] = useState<number | null>(null);
  const [thumbnailFrameRef, setThumbnailFrameRef] = useState<{
    fileIndex: number;
    ms: number;
  } | null>(null);
  const [thumbnailEntryName, setThumbnailEntryName] = useState<string | undefined>(undefined);

  const setThumbnail = useCallback((file: File, preview: string) => {
    setThumbnailFile(file);
    setThumbnailPreview(preview);
    setThumbnailPageRef(null);
    setThumbnailFrameRef(null);
    setThumbnailEntryName(undefined);
  }, []);

  const setThumbnailFromPage = useCallback((page: number, preview: string, entryName?: string) => {
    setThumbnailFile(null);
    setThumbnailPreview(preview);
    setThumbnailPageRef(page);
    setThumbnailFrameRef(null);
    setThumbnailEntryName(entryName);
  }, []);

  const setThumbnailFromFrame = useCallback((fileIndex: number, ms: number, preview: string) => {
    setThumbnailFile(null);
    setThumbnailPreview(preview);
    setThumbnailPageRef(null);
    setThumbnailFrameRef({ fileIndex, ms });
    setThumbnailEntryName(undefined);
  }, []);

  const clearThumbnail = useCallback(() => {
    setThumbnailFile(null);
    setThumbnailPreview('');
    setThumbnailPageRef(null);
    setThumbnailFrameRef(null);
    setThumbnailEntryName(undefined);
  }, []);

  const thumbnailModified = thumbnailPreview !== (form.content?.thumbnailUrl ?? '');

  const resetThumbnail = useCallback(() => {
    setThumbnailFile(null);
    setThumbnailPreview(form.content?.thumbnailUrl ?? '');
    setThumbnailPageRef(null);
    setThumbnailFrameRef(null);
    setThumbnailEntryName(undefined);
  }, [form.content?.thumbnailUrl]);

  const handleOpenConfirm = useCallback(
    (scrollToError?: () => void) => {
      runEditOpenConfirm({
        title: form.title,
        hasDeletedExistingFiles: slots.hasDeletedExistingFiles,
        selectedVariantFileSlot: slots.selectedVariantFileSlot,
        existingSlots: slots.existingSlots,
        setSelectedSlotId: slots.setSelectedSlotId,
        setFormErrors: form.setFormErrors,
        setError: (msg) => form.setError(msg),
        extraValidation: () => extraValidation(form),
        setIsConfirmOpen,
        scrollToError
      });
    },
    [form, slots, extraValidation]
  );

  const handleConfirmed = useCallback(
    async (slot0Keep?: KeepEntry[] | null, variantKeepBySlotId?: Record<string, KeepEntry[]>) => {
      if (!form.content || !form.initialValues) return;
      setIsConfirmOpen(false);
      // 確認ダイアログの履歴を巻き戻してから保存（成功時の navigate）へ進む。先に遷移すると巻き戻しの go が遷移先を打ち消す
      await waitForModalRewind();
      form.setIsSubmitting(true);
      try {
        const body = buildEditContentBody({
          form,
          slots,
          extraSection: buildPlatformSection(form),
          initialReleaseDate: form.initialValues.releaseDate
        });
        await submitEditContent({
          contentId: form.content.id,
          body,
          thumbnailFile,
          thumbnailPreview,
          thumbnailPageRef,
          thumbnailFrameRef,
          thumbnailCleared: thumbnailPreview === '' && !!form.content.thumbnailUrl,
          deletedVariantIds: slots.deletedVariantIds,
          allNewFileSlots: slots.allNewFileSlots,
          contentTitle: form.title,
          contentTypeId: form.contentTypeId || null,
          variantThumbnailChanges: slots.variantThumbnailChanges,
          slot0Keep,
          variantKeepBySlotId,
          enqueueUpload,
          beforeEnqueue: runBeforeEnqueue,
          afterSave: runAfterSave,
          navigate
        });
        await refreshMasterData();
      } catch (err) {
        form.setError(err instanceof Error ? err.message : '更新に失敗しました');
      } finally {
        form.setIsSubmitting(false);
      }
    },
    [
      form,
      slots,
      thumbnailFile,
      thumbnailPreview,
      thumbnailPageRef,
      thumbnailFrameRef,
      buildPlatformSection,
      enqueueUpload,
      runBeforeEnqueue,
      runAfterSave,
      navigate,
      refreshMasterData
    ]
  );

  return {
    isConfirmOpen,
    setIsConfirmOpen,
    handleOpenConfirm,
    handleConfirmed,
    thumbnailPreview,
    setThumbnail,
    setThumbnailFromPage,
    setThumbnailFromFrame,
    clearThumbnail,
    thumbnailModified,
    resetThumbnail,
    thumbnailPageRef,
    thumbnailFrameRef,
    thumbnailEntryName,
    setAfterSave,
    setBeforeEnqueue
  };
}
