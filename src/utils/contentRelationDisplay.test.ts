import { describe, it, expect } from 'vitest';
import {
  externalHref,
  relationReverseSentence,
  relationRoleLabel,
  relationSentence,
  relationsForTab
} from './contentRelationDisplay';
import { RELATION_ROLES } from '../../server/helpers/contentRelations/roles';
import type { ContentRelationDto, NextWorkDto } from '../types/contentRelation';

const relation = (id: number): ContentRelationDto => ({
  id,
  role: 'sequel',
  note: null,
  work: null,
  external: { title: 't', url: 'https://example.com/', host: 'example.com' }
});

describe('relationRoleLabel', () => {
  it('役割ごとの呼び名を返す', () => {
    expect(RELATION_ROLES.map(relationRoleLabel)).toEqual([
      '続き',
      '前',
      '挿絵',
      '本文',
      '完全版',
      '試し読み',
      '関連'
    ]);
  });
});

describe('向きの文', () => {
  it('この作品から見た相手の役割を述べる', () => {
    expect(relationSentence('illustration', '挿絵集')).toBe('この作品の「挿絵」は「挿絵集」');
  });

  it('所持している相手には、反対側の呼び名で出る文を添える', () => {
    expect(relationReverseSentence('illustration', true)).toBe(
      '相手の画面では、この作品が「本文」として出ます'
    );
    expect(relationReverseSentence('sequel', true)).toBe(
      '相手の画面では、この作品が「前」として出ます'
    );
  });

  it('未所持の相手には画面が無いので出さない', () => {
    expect(relationReverseSentence('sequel', false)).toBeNull();
  });
});

describe('relationsForTab', () => {
  const list = [relation(1), relation(2)];

  it('カードに出す手動の続きは一覧から除く', () => {
    const next: NextWorkDto = { source: 'relation', relation: list[0] };
    expect(relationsForTab(list, next).map((r) => r.id)).toEqual([2]);
  });

  it('シリーズ由来の続き・続き無しでは全件を返す', () => {
    const next: NextWorkDto = {
      source: 'series',
      work: {
        id: 9,
        title: 'next',
        thumbnailUrl: null,
        contentTypeId: 'manga',
        platformName: null,
        volNumber: 2,
        progressPercent: 0,
        isCompleted: false,
        uploadState: null
      }
    };
    expect(relationsForTab(list, next)).toEqual(list);
    expect(relationsForTab(list, null)).toEqual(list);
  });
});

describe('externalHref', () => {
  it('http(s) の URL だけを通す', () => {
    expect(externalHref('https://example.com/a')).toBe('https://example.com/a');
    expect(externalHref('HTTP://example.com')).toBe('HTTP://example.com');
    expect(externalHref('javascript:alert(1)')).toBeNull();
    expect(externalHref('data:text/html,x')).toBeNull();
    expect(externalHref('//example.com')).toBeNull();
  });
});
