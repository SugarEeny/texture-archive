import type { MasterData } from '../../services/api';

export interface VariantSlotForPreview {
  label: string;
  contentTypeId: string;
  maturityRatingId?: string;
  score?: number | null;
  creators?: Array<{ id: number | null; name: string; roleId: string }>;
  tags?: Array<{ id: number | null; name: string; primaryParentTitle?: string | null }>;
}

export function buildVariantPreviewProps(
  slot: VariantSlotForPreview,
  masterData: MasterData | null
) {
  return {
    title: slot.label || '',
    score: slot.score ?? null,
    contentTypeId: slot.contentTypeId,
    contentTypeName: masterData?.contentTypes.find((c) => c.id === slot.contentTypeId)?.name,
    maturityRatingName: masterData?.maturityRatings.find((m) => m.id === slot.maturityRatingId)
      ?.name,
    creators: (slot.creators ?? []).map((c) => ({
      name: c.name,
      role: masterData?.creatorTypes.find((t) => t.id === c.roleId)?.name
    })),
    tags: (slot.tags ?? []).map((t) => ({ name: t.name }))
  };
}
