import { formValueOf } from '../../utils/releaseDateTime';
import type { ContentDetail } from '../../types/ui';
import type { CreatorEntry } from '../useCreatorForm';
import type { TagEntry } from '../useTagForm';

interface MasterDataForInit {
  platforms: { id: string | number; name: string }[];
}

export interface CommonInitial {
  title: string;
  score: number | null;
  contentTypeId: string;
  maturityRatingId: string;
  platformId: number | '';
  externalId: string;
  url: string;
  description: string;
  releaseDate: string;
  creators: CreatorEntry[];
  tags: TagEntry[];
}

export function extractCommonInitial(
  content: ContentDetail,
  masterDataRaw: MasterDataForInit
): CommonInitial {
  const foundPlatform = masterDataRaw.platforms.find((p) => p.name === content.platformName);
  const platformId: number | '' = foundPlatform ? Number(foundPlatform.id) : '';
  const releaseDate = formValueOf(content.releaseDate, content.releasedAt);
  const creators: CreatorEntry[] = content.creatorList.map((c) => ({
    id: c.id,
    name: c.name,
    roleId: c.roleId
  }));
  const tags: TagEntry[] = content.tags.map((t) => ({
    id: t.id,
    name: t.name,
    primaryParentTitle: t.primaryParentTitle ?? null
  }));
  return {
    title: content.title,
    score: content.score,
    contentTypeId: content.contentTypeId,
    maturityRatingId: content.maturityRatingId,
    platformId,
    externalId: content.externalId ?? '',
    url: content.url ?? '',
    description: content.description ?? '',
    releaseDate,
    creators,
    tags
  };
}
