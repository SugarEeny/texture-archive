import { splitReleaseFormValue } from '../../utils/releaseDateTime';
import type { RelationChanges } from '../../../server/helpers/contentRelations/relationSchema';

interface EditFormLike {
  title: string;
  score: number | null;
  volNumber?: string;
  contentTypeId: string;
  maturityRatingId: string;
  platformId: number | '';
  externalId: string;
  url: string;
  description: string;
  releaseDate: string;
  creators: { id?: number | null; name: string; roleId: string }[];
  tags: { id?: number | null; name: string }[];
  /** 差分が無ければ changes は undefined */
  relations?: { changes?: RelationChanges };
}

interface EditSlotsLike {
  existingSlots: {
    kind: string;
    contentId?: number | null;
    label?: string | null;
    markedForDeletion?: boolean;
    contentTypeId?: string | null;
    maturityRatingId?: string | null;
    score?: number | null;
    creators?: { id?: number | null; name: string; roleId: string }[] | null;
    tags?: { id?: number | null; name: string }[] | null;
  }[];
}

interface BuildEditContentBodyParams {
  form: EditFormLike;
  slots: EditSlotsLike;
  extraSection: Record<string, unknown>;
  /** 初期値の日付欄（フォームの値）。同じなら releaseDate / releasedAt を送らない。省略時は常に送る */
  initialReleaseDate?: string;
}

export function buildEditContentBody({
  form,
  slots,
  extraSection,
  initialReleaseDate
}: BuildEditContentBodyParams): Record<string, unknown> {
  return {
    title: form.title.trim(),
    score: form.score,
    volNumber:
      form.volNumber !== undefined && form.volNumber !== '' ? parseFloat(form.volNumber) : null,
    contentTypeId: form.contentTypeId || null,
    maturityRatingId: form.maturityRatingId || null,
    platformId: form.platformId || null,
    externalId: form.externalId.trim() || null,
    url: form.url.trim() || null,
    // 空は null（サーバーも畳む）。本文の前後の空白は保つ
    description: form.description.trim() ? form.description : null,
    // 端末の TZ とサイトの地域が違うと日付が食い違いうるので、触っていない日付は送らない
    ...(form.releaseDate === initialReleaseDate ? {} : splitReleaseFormValue(form.releaseDate)),
    creators: form.creators.filter((c) => c.name.trim() && c.roleId),
    tags: form.tags,
    creatorMode: 'overwrite',
    tagMode: 'overwrite',
    label: slots.existingSlots[0]?.label ?? null,
    variantLabels: slots.existingSlots
      .filter((s) => s.kind === 'existing-variant' && s.contentId != null)
      .map((s) => ({ id: s.contentId!, label: s.label ?? null })),
    variantUpdates: slots.existingSlots
      .filter((s) => s.kind === 'existing-variant' && !s.markedForDeletion && s.contentId != null)
      .map((s) => ({
        id: s.contentId!,
        contentTypeId: s.contentTypeId || null,
        maturityRatingId: s.maturityRatingId || null,
        score: s.score ?? null,
        creators: s.creators ?? [],
        tags: s.tags ?? []
      })),
    ...(form.relations?.changes ? { relationChanges: form.relations.changes } : {}),
    ...extraSection
  };
}
