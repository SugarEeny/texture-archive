interface RunEditOpenConfirmParams {
  title: string;
  hasDeletedExistingFiles: boolean;
  selectedVariantFileSlot: unknown;
  existingSlots: { id: string }[];
  setSelectedSlotId: (id: string) => void;
  setFormErrors: (fn: (prev: Record<string, string>) => Record<string, string>) => void;
  setError: (msg: string) => void;
  extraValidation: () => { ok: true } | { ok: false; setError: () => void };
  setIsConfirmOpen: (v: boolean) => void;
  scrollToError?: () => void;
}

export function runEditOpenConfirm(p: RunEditOpenConfirmParams): void {
  const switchToMainAndScroll = () => {
    if (p.selectedVariantFileSlot) {
      p.setSelectedSlotId(p.existingSlots[0]?.id ?? 'main');
      requestAnimationFrame(() => requestAnimationFrame(() => p.scrollToError?.()));
    } else {
      p.scrollToError?.();
    }
  };

  if (!p.title.trim()) {
    p.setFormErrors((prev) => ({ ...prev, title: 'タイトルは必須です' }));
    p.setError('入力内容に不備があります');
    switchToMainAndScroll();
    return;
  }

  const extra = p.extraValidation();
  if (!extra.ok) {
    extra.setError();
    switchToMainAndScroll();
    return;
  }

  p.setIsConfirmOpen(true);
}
