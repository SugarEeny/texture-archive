import { splitReleaseFormValue } from '../../utils/releaseDateTime';
import type { FileSlot } from '../../utils/fileUtils';
import { toRelationInput, type RelationDraft } from '../relations/relationDrafts';

interface BuildCommonBodyParams {
  title: string;
  score: number | null;
  volNumber?: number | null;
  seriesName?: string;
  contentTypeId: string;
  maturityRatingId: string;
  platformId: number | '';
  externalId?: string;
  url?: string;
  description?: string;
  releaseDate: string;
  fileSlots: FileSlot[];
  creators: { id: number | null; name: string; roleId: string }[];
  tags: { id: number | null; name: string }[];
  relations?: RelationDraft[];
  platformSection: Record<string, unknown>;
}

export function buildCommonBody({
  title,
  score,
  volNumber,
  seriesName,
  contentTypeId,
  maturityRatingId,
  platformId,
  externalId,
  url,
  description,
  releaseDate,
  fileSlots,
  creators,
  tags,
  relations,
  platformSection
}: BuildCommonBodyParams): Record<string, unknown> {
  const body: Record<string, unknown> = {
    title,
    score,
    volNumber: volNumber ?? null,
    ...(seriesName !== undefined ? { seriesName: seriesName || null } : {}),
    contentTypeId: contentTypeId || null,
    maturityRatingId: maturityRatingId || null,
    platformId: platformId || null,
    externalId: externalId?.trim() || null,
    url: url?.trim() || null,
    // 空は送らず null（サーバーも畳むが、本文の前後の空白は保つ）
    description: description?.trim() ? description : null,
    ...splitReleaseFormValue(releaseDate),
    label: fileSlots[0]?.label || null,
    ...platformSection
  };

  const validCreators = creators.filter((c) => c.name.trim() && c.roleId);
  if (validCreators.length > 0) {
    body.creators = validCreators.map((c) => ({ id: c.id, name: c.name.trim(), roleId: c.roleId }));
  }

  if (tags.length > 0) {
    body.tags = tags;
  }

  if (relations && relations.length > 0) {
    body.relations = relations.map((r) => toRelationInput(r.value));
  }

  return body;
}
