import { buildVariantPreviewProps } from '../add-content/buildVariantPreviewProps';
import type { EditShellSlotsLike, EditShellPageLike } from './EditContentShellTypes';
import type { MasterData } from '../../services/api';
import type { ComponentProps } from 'react';
import type { ContentCardPreview } from '../common/ContentCardPreview';

type PreviewBase = Omit<
  ComponentProps<typeof ContentCardPreview>,
  'onSetThumbnail' | 'onClearThumbnail' | 'thumbnailModified' | 'onResetThumbnail'
>;

type SlotsPick = Pick<
  EditShellSlotsLike,
  | 'selectedVariantFileSlot'
  | 'initialVariantFileSlot'
  | 'setVariantThumbnail'
  | 'clearVariantThumbnail'
  | 'resetVariantThumbnail'
  | 'setNewVariantThumbnail'
  | 'clearNewVariantThumbnail'
  | 'resetNewVariantThumbnail'
>;

export function useEditShellPreviewProps(
  slots: SlotsPick,
  page: EditShellPageLike,
  masterData: MasterData,
  previewProps: PreviewBase
) {
  const { selectedVariantFileSlot } = slots;
  const initialVariantFileSlot = slots.initialVariantFileSlot as {
    thumbnailPreview?: string;
  } | null;
  const isNewVariant = selectedVariantFileSlot?.id.startsWith('new-variant-') ?? false;

  const basePreviewProps = selectedVariantFileSlot
    ? {
        ...buildVariantPreviewProps(selectedVariantFileSlot, masterData),
        thumbnailPreview: selectedVariantFileSlot.thumbnailPreview ?? ''
      }
    : previewProps;

  let thumbnailHandlers;
  if (!selectedVariantFileSlot) {
    thumbnailHandlers = {
      onSetThumbnail: page.setThumbnail,
      onClearThumbnail: page.clearThumbnail,
      thumbnailModified: page.thumbnailModified,
      onResetThumbnail: page.resetThumbnail
    };
  } else if (isNewVariant) {
    thumbnailHandlers = {
      onSetThumbnail: (file: File, preview: string) =>
        slots.setNewVariantThumbnail?.(selectedVariantFileSlot.id, file, preview),
      onClearThumbnail: () => slots.clearNewVariantThumbnail?.(selectedVariantFileSlot.id),
      thumbnailModified: !!selectedVariantFileSlot.thumbnailPreview,
      onResetThumbnail: () => slots.resetNewVariantThumbnail?.(selectedVariantFileSlot.id)
    };
  } else {
    thumbnailHandlers = {
      onSetThumbnail: (file: File, preview: string) =>
        slots.setVariantThumbnail?.(selectedVariantFileSlot.id, file, preview),
      onClearThumbnail: () => slots.clearVariantThumbnail?.(selectedVariantFileSlot.id),
      thumbnailModified:
        (selectedVariantFileSlot.thumbnailPreview ?? '') !==
        (initialVariantFileSlot?.thumbnailPreview ?? ''),
      onResetThumbnail: () => slots.resetVariantThumbnail?.(selectedVariantFileSlot.id)
    };
  }

  return { ...basePreviewProps, ...thumbnailHandlers };
}
