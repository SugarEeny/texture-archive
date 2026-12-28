import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import type { CreatePriceRecordInput } from '../../services/api';
import type { FileSlot } from '../../utils/fileUtils';
import { fetchPreviewBlob } from './fetchPreviewBlob';
import type { BeforeEnqueue } from '../addForm/submitContent';

/** 保存後の副作用（採録の attach → 記事）。作成された作品の id を受け取る */
export type AfterCreate = (id: number) => Promise<unknown> | unknown;

interface AddFormLike {
  title: string;
  setError: (msg: string | null) => void;
  validate: (
    fileSlots: FileSlot[],
    onError?: () => void,
    setSelectedSlotId?: (id: string) => void
  ) => boolean;
  handleSubmit: (
    fileSlots: FileSlot[],
    onError?: () => void,
    blob?: Blob | null,
    onSuccess?: (id: number) => void | Promise<void>,
    priceInputs?: CreatePriceRecordInput[],
    beforeEnqueue?: BeforeEnqueue
  ) => void;
  resetForm: () => void;
}

interface AddFilesLike {
  fileSlots: FileSlot[];
  selectedSlotId: string;
  setSelectedSlotId: (id: string) => void;
  clearSlotFiles: (slotId: string) => void;
  resetSlots: () => void;
}

interface UseAddPageBaseParams {
  form: AddFormLike;
  files: AddFilesLike;
  withPriceInputs: boolean;
}

export function useAddPageBase({ form, files, withPriceInputs }: UseAddPageBaseParams) {
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [priceInputs, setPriceInputs] = useState<CreatePriceRecordInput[]>([]);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  /** 保存に成功した回数。Shell の候補ランキングを取り直すきっかけに使う */
  const [savedCount, setSavedCount] = useState(0);
  /**
   * 保存後の副作用の登録口。**一回きり**: 実行時に取り出して null にする。
   * 続けて別作品を登録したとき、前の採録の鍵で attach しないため
   */
  const afterCreateRef = useRef<AfterCreate | null>(null);
  const setAfterCreate = useCallback((fn: AfterCreate | null) => {
    afterCreateRef.current = fn;
  }, []);

  /**
   * 作品の作成後・enqueue の前に走らせる処理の登録口（記事の保存）。afterCreate と違い**一回きりではない**:
   * Shell が毎回最新の下書きを読む関数を 1 度登録しておく。ref なので登録で再レンダーしない
   */
  const beforeEnqueueRef = useRef<BeforeEnqueue | null>(null);
  const setBeforeEnqueue = useCallback((fn: BeforeEnqueue | null) => {
    beforeEnqueueRef.current = fn;
  }, []);

  useEffect(() => {
    if (successMessage) {
      const timer = setTimeout(() => setSuccessMessage(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [successMessage]);

  const selectedSlot = useMemo(
    () => files.fileSlots.find((s) => s.id === files.selectedSlotId) ?? files.fileSlots[0]!,
    [files.fileSlots, files.selectedSlotId]
  );

  const handleClearFiles = useCallback(
    (slotId: string) => {
      // useFileSlots.clearSlotFiles はサムネもクリアする
      files.clearSlotFiles(slotId);
    },
    [files]
  );

  const handleOpenConfirm = useCallback(
    (onFormScroll: () => void) => {
      // フォームエラー時: バリアントスロット表示中はメインに切り替えてからスクロール
      const handleFormError = () => {
        if (files.selectedSlotId !== 'main') {
          files.setSelectedSlotId('main');
          requestAnimationFrame(() => requestAnimationFrame(onFormScroll));
        } else {
          onFormScroll();
        }
      };
      if (form.validate(files.fileSlots, handleFormError, files.setSelectedSlotId)) {
        setIsConfirmOpen(true);
      }
    },
    [form, files]
  );

  const handleConfirmed = useCallback(async () => {
    setIsConfirmOpen(false);
    // メインスロットのサムネを blob 化して submit へ
    const mainSlot = files.fileSlots.find((s) => s.id === 'main');
    const thumbnailBlob = await fetchPreviewBlob(mainSlot?.thumbnailPreview ?? '');
    const onSuccess = async (id: number) => {
      const title = form.title;
      const afterCreate = afterCreateRef.current;
      afterCreateRef.current = null;
      let afterError: string | null = null;
      if (afterCreate) {
        try {
          await afterCreate(id);
        } catch (err) {
          afterError = err instanceof Error ? err.message : '保存後の処理に失敗しました';
        }
      }
      // 作品は保存済みなので、副作用が失敗してもフォームは片付けて成功は伝える
      form.resetForm();
      files.resetSlots();
      if (withPriceInputs) setPriceInputs([]);
      setSavedCount((n) => n + 1);
      setSuccessMessage(`「${title}」をキューに追加しました`);
      // resetForm が setError(null) を含むので、その後で出す（先に出すと消える）
      if (afterError) form.setError(afterError);
    };
    const beforeEnqueue = beforeEnqueueRef.current;
    if (beforeEnqueue) {
      // 登録があるときだけ末尾の引数を足す（無いときの呼び出しの形は従来のまま）
      form.handleSubmit(
        files.fileSlots,
        undefined,
        thumbnailBlob,
        onSuccess,
        withPriceInputs ? priceInputs : undefined,
        beforeEnqueue
      );
    } else if (withPriceInputs) {
      form.handleSubmit(files.fileSlots, undefined, thumbnailBlob, onSuccess, priceInputs);
    } else {
      form.handleSubmit(files.fileSlots, undefined, thumbnailBlob, onSuccess);
    }
  }, [form, files, priceInputs, withPriceInputs]);

  return {
    isConfirmOpen,
    setIsConfirmOpen,
    priceInputs,
    setPriceInputs,
    selectedSlot,
    handleClearFiles,
    handleOpenConfirm,
    handleConfirmed,
    successMessage,
    setSuccessMessage,
    savedCount,
    setAfterCreate,
    setBeforeEnqueue
  };
}
