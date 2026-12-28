import type { BaseModifiableField } from './types';

interface CommonInitialValues {
  title: string;
  score: number | null;
  contentTypeId: string;
  maturityRatingId: string;
  platformId: number | '';
  externalId: string;
  url: string;
  description: string;
  releaseDate: string;
}

interface CommonSetters {
  setTitle: (v: string) => void;
  setScore: (v: number | null) => void;
  setContentTypeId: (v: string) => void;
  setMaturityRatingId: (v: string) => void;
  setPlatformId: (v: number | '') => void;
  setExternalId: (v: string) => void;
  setUrl: (v: string) => void;
  setDescription: (v: string) => void;
  setReleaseDate: (v: string) => void;
}

export function buildCommonResetMap(
  initial: CommonInitialValues,
  setters: CommonSetters
): Record<BaseModifiableField, () => void> {
  return {
    title: () => setters.setTitle(initial.title),
    score: () => setters.setScore(initial.score),
    contentTypeId: () => setters.setContentTypeId(initial.contentTypeId),
    maturityRatingId: () => setters.setMaturityRatingId(initial.maturityRatingId),
    platformId: () => setters.setPlatformId(initial.platformId),
    releaseDate: () => setters.setReleaseDate(initial.releaseDate),
    externalId: () => setters.setExternalId(initial.externalId),
    url: () => setters.setUrl(initial.url),
    description: () => setters.setDescription(initial.description)
  };
}
