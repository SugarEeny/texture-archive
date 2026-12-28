import { describe, it, expect } from 'vitest';
import { buildSubmission, resolveTarget, type RelationFormValues } from './relationForm';
import type { RelationCandidate } from './relationCandidate';
import type { RelationValue } from '../../types/contentRelation';

const candidate: RelationCandidate = {
  id: 7,
  title: '挿絵集',
  thumbnailUrl: null,
  contentTypeId: 'image',
  platformName: 'X',
  volNumber: null,
  progressPercent: 0,
  isCompleted: false
};

const values = (overrides: Partial<RelationFormValues> = {}): RelationFormValues => ({
  role: 'illustration',
  note: '',
  source: 'library',
  selected: null,
  title: '',
  url: '',
  ...overrides
});

const external: RelationValue = {
  role: 'sequel',
  note: null,
  work: null,
  external: { title: '第二話', url: 'https://example.com/2', host: 'example.com' }
};

describe('resolveTarget', () => {
  it('ライブラリは選ぶまで null', () => {
    expect(resolveTarget({ type: 'add' }, values())).toBeNull();
    expect(resolveTarget({ type: 'add' }, values({ selected: candidate }))?.work?.id).toBe(7);
  });

  it('URL 登録は題名と http(s) の URL が揃うまで null', () => {
    const base = { source: 'url' as const, title: ' 第二話 ', url: 'example.com/2' };
    expect(resolveTarget({ type: 'add' }, values({ ...base, title: '  ' }))).toBeNull();
    expect(resolveTarget({ type: 'add' }, values({ ...base, url: 'javascript:1' }))).toBeNull();
    expect(resolveTarget({ type: 'add' }, values(base))?.external).toEqual({
      title: '第二話',
      url: 'https://example.com/2',
      host: 'example.com'
    });
  });

  it('未所持の編集は入力中の題名と URL、置き換えは選んだ作品にする', () => {
    const edit = { type: 'edit' as const, relation: external };
    const input = { title: '第二話', url: 'https://example.com/3' };
    expect(resolveTarget(edit, values(input))?.external?.url).toBe('https://example.com/3');
    expect(resolveTarget(edit, values({ ...input, title: ' ' }))).toBeNull();
    const replace = { type: 'replace' as const, relation: external };
    expect(resolveTarget(replace, values({ source: 'url' }))).toBeNull();
    expect(resolveTarget(replace, values({ selected: candidate }))?.work?.id).toBe(7);
  });
});

describe('buildSubmission', () => {
  it('追加: 所持は partnerContentId、空白だけのメモは null', () => {
    const v = values({ note: '  ', selected: candidate });
    const target = resolveTarget({ type: 'add' }, v)!;
    expect(buildSubmission({ type: 'add' }, v, target)).toMatchObject({
      type: 'add',
      input: { role: 'illustration', note: null, partnerContentId: 7 },
      value: { role: 'illustration', note: null, work: { id: 7, uploadState: null } }
    });
  });

  it('追加: 未所持は題名と URL', () => {
    const v = values({ source: 'url', title: 't', url: 'https://a.test/x', note: ' m ' });
    const target = resolveTarget({ type: 'add' }, v)!;
    expect(buildSubmission({ type: 'add' }, v, target)).toMatchObject({
      type: 'add',
      input: {
        role: 'illustration',
        note: 'm',
        externalTitle: 't',
        externalUrl: 'https://a.test/x'
      }
    });
  });

  it('編集は role と note、置き換えは partnerContentId を足す', () => {
    const edit = { type: 'edit' as const, relation: external };
    const v = values({
      role: 'related',
      note: 'm',
      selected: candidate,
      title: '第二話',
      url: 'example.com/3'
    });
    expect(buildSubmission(edit, v, resolveTarget(edit, v)!)).toMatchObject({
      type: 'edit',
      patch: { role: 'related', note: 'm', externalUrl: 'https://example.com/3' }
    });
    const replace = { type: 'replace' as const, relation: external };
    expect(buildSubmission(replace, v, resolveTarget(replace, v)!)).toMatchObject({
      type: 'replace',
      patch: { role: 'related', note: 'm', partnerContentId: 7 }
    });
  });
});
