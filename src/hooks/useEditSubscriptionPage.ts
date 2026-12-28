import { useCallback, useRef } from 'react';
import { api } from '../services/api';
import type { useEditSubscriptionForm } from './useEditSubscriptionForm';
import type { useEditFileSlots } from './useEditFileSlots';
import { useEditPageBase } from './pageBase/useEditPageBase';

type FormState = ReturnType<typeof useEditSubscriptionForm>;
type SlotState = ReturnType<typeof useEditFileSlots>;

export function useEditSubscriptionPage(form: FormState, slots: SlotState) {
  // 送信直前に確定したプラン id を buildPlatformSection へ渡す受け渡し口。
  // setState だと同じタスクの中で読めないので ref にする（新規プランは PUT の前に作る）
  const planIdRef = useRef<number | null>(null);

  const base = useEditPageBase({
    form,
    slots,
    extraValidation: () =>
      form.authorName.trim()
        ? { ok: true }
        : {
            ok: false,
            setError: () => {
              form.setFormErrors((prev) => ({ ...prev, author: '作者名は必須です' }));
              form.setError('入力内容に不備があります');
            }
          },
    buildPlatformSection: () => ({
      ...(form.seriesName.trim() ? { seriesName: form.seriesName.trim() } : { seriesName: '' }),
      subscription: {
        authorName: form.authorName.trim(),
        // authorId は number しか許されない（zod で nullable でない）ため、
        // 未確定のときはキーごと落としてサーバの名前解決に任せる
        ...(form.authorId != null ? { authorId: form.authorId } : {}),
        // null は「プランを外す」。キー自体は常に送る（編集画面はプランを外せる必要がある）
        planId: planIdRef.current
      }
    })
  });
  /**
   * 保存を確定する。候補に無いプラン名なら**先にプランを作ってから** PUT する。
   * これをやらないと「(新規作成)」バッジが出ているのに何も作られず、プランも外れる。
   */
  const handleConfirmed = useCallback<typeof base.handleConfirmed>(
    async (...args) => {
      const trimmedPlanName = form.planName.trim();
      if (!form.planId && trimmedPlanName) {
        const created = await api.createSubscriptionPlan({
          name: trimmedPlanName,
          tier: form.planTier || 1,
          // 追加フォームと同じく id 優先。名前だと同名別人の下に作られる
          ...(form.authorId != null
            ? { authorId: form.authorId }
            : { authorName: form.authorName.trim() })
        });
        planIdRef.current = created.id;
      } else {
        planIdRef.current = form.planId || null;
      }
      await base.handleConfirmed(...args);
    },
    [base, form.planName, form.planId, form.planTier, form.authorId, form.authorName]
  );

  return {
    isConfirmOpen: base.isConfirmOpen,
    setIsConfirmOpen: base.setIsConfirmOpen,
    handleOpenConfirm: base.handleOpenConfirm,
    handleConfirmed,
    thumbnailPreview: base.thumbnailPreview,
    setThumbnail: base.setThumbnail,
    setThumbnailFromPage: base.setThumbnailFromPage,
    setThumbnailFromFrame: base.setThumbnailFromFrame,
    clearThumbnail: base.clearThumbnail,
    thumbnailModified: base.thumbnailModified,
    resetThumbnail: base.resetThumbnail,
    thumbnailEntryName: base.thumbnailEntryName,
    setAfterSave: base.setAfterSave,
    setBeforeEnqueue: base.setBeforeEnqueue
  };
}
