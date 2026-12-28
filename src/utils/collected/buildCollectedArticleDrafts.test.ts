import { describe, it, expect } from 'vitest';
import { isDraftDirty, isDraftTouched } from '../articleDrafts/articleDraftSummary';
import { buildCollectedArticleDrafts } from './buildCollectedArticleDrafts';

const collected = {
  id: 12,
  url: 'https://example.test/p/1',
  payload: { title: '魔女の旅', releaseDate: '2026-03-05', creators: [], tagNames: [] }
} as unknown as Parameters<typeof buildCollectedArticleDrafts>[0]['collected'];

let n = 0;
const newKey = () => `k${(n += 1)}`;
const build = (over: Partial<Parameters<typeof buildCollectedArticleDrafts>[0]> = {}) =>
  buildCollectedArticleDrafts({ collected, newKey, ...over });

describe('buildCollectedArticleDrafts', () => {
  it('何も選んでいなければ空', () => {
    expect(build()).toEqual([]);
    expect(build({ articleBody: '' })).toEqual([]);
  });

  it('記事本文は collectedPost・採録の id・出所の URL / 題名 / 公開日を持つ', () => {
    const [d] = build({ articleBody: '本文 ![](ta:images/1)' });
    expect(d).toMatchObject({
      origin: 'collectedPost',
      collectedId: 12,
      articleId: null,
      removed: false,
      summary: { label: '魔女の旅' }
    });
    expect(d.form).toMatchObject({
      title: '魔女の旅',
      body: '本文 ![](ta:images/1)',
      sourceUrl: 'https://example.test/p/1'
    });
    // 公開日は暦の日付 0 時 UTC を端末のローカル時刻で表した値（空でなければよい）
    expect(d.form?.publishedAt).toMatch(/^2026-03-0[45]T\d\d:\d\d$/);
  });

  it('公開日時の元の値を保つ（欄は分までなので、保存で秒を落とさないため）', () => {
    const [d] = build({ articleBody: '本文' });
    expect(d.exactPublishedAt?.form).toBe(d.form?.publishedAt);
    expect(new Date(d.exactPublishedAt!.iso).getTime()).toBe(Date.UTC(2026, 2, 5));
  });

  it('説明文は下書きにしない（基本情報の紹介文欄へ入る）。記事本文だけが下書きになる', () => {
    const drafts = build({ articleBody: '本文' });
    expect(drafts.map((x) => x.origin)).toEqual(['collectedPost']);
  });

  it('触っていない（initial と同じ）が、保存では作られる（dirty）', () => {
    const [d] = build({ articleBody: '本文' });
    expect(d.initial).toBe(d.form);
    expect(isDraftTouched(d)).toBe(false);
    expect(isDraftDirty(d)).toBe(true);
  });

  it('asMain: 本文は本体の下書き（target: main）になり、採録の id を持つ。既定は子の記事', () => {
    const [m] = build({ articleBody: '本文', asMain: true });
    expect(m).toMatchObject({ target: 'main', origin: 'collectedPost', collectedId: 12 });
    expect(isDraftDirty(m)).toBe(true);
    expect(build({ articleBody: '本文' })[0].target).toBe('child');
  });
});
