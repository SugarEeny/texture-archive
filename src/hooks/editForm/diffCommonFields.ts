import type { BaseModifiableField } from './types';

interface CommonValues {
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

export function diffCommonFields(
  current: CommonValues,
  initial: CommonValues
): Set<BaseModifiableField> {
  const fields = new Set<BaseModifiableField>();
  if (current.title !== initial.title) fields.add('title');
  if (current.score !== initial.score) fields.add('score');
  if (current.contentTypeId !== initial.contentTypeId) fields.add('contentTypeId');
  if (current.maturityRatingId !== initial.maturityRatingId) fields.add('maturityRatingId');
  if (current.platformId !== initial.platformId) fields.add('platformId');
  if (current.releaseDate !== initial.releaseDate) fields.add('releaseDate');
  if (current.externalId !== initial.externalId) fields.add('externalId');
  if (current.url !== initial.url) fields.add('url');
  if (current.description !== initial.description) fields.add('description');
  return fields;
}
