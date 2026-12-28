import type { ContentRelationDto, RelationWork } from '../../types/contentRelation';

/** 下書きまわりのテストで共有する値 */
export const work = (id: number, title: string): RelationWork => ({
  id,
  title,
  thumbnailUrl: null,
  contentTypeId: 'novel',
  platformName: 'X',
  volNumber: null,
  progressPercent: 0,
  isCompleted: false,
  uploadState: null
});

export const ownedDto: ContentRelationDto = {
  id: 1,
  role: 'illustration',
  note: '第 3 章',
  work: work(10, '挿絵集'),
  external: null
};

export const externalDto: ContentRelationDto = {
  id: 2,
  role: 'sequel',
  note: null,
  work: null,
  external: { title: '第二話', url: 'https://example.com/2', host: 'example.com' }
};
