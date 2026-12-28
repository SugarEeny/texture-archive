import { describe, expect, it } from 'vitest';
import { buildCollectedArticleInput } from './buildCollectedArticleInput';

const COLLECTED = {
  id: 7,
  url: 'https://example.test/post/1',
  payload: { creators: [], tagNames: [], title: '投稿の題名', releaseDate: '2026-03-05' }
};

describe('buildCollectedArticleInput', () => {
  it('題名・本文・出所 URL・採録 id を載せる', () => {
    expect(buildCollectedArticleInput(COLLECTED, '本文 ![a](ta:images/1)')).toEqual({
      title: '投稿の題名',
      body: '本文 ![a](ta:images/1)',
      sourceUrl: 'https://example.test/post/1',
      publishedAt: '2026-03-05T00:00:00.000Z',
      collectedId: 7
    });
  });

  it('題名・発売日が無ければ null（sourceUrl は常に入る）', () => {
    const input = buildCollectedArticleInput(
      { ...COLLECTED, payload: { creators: [], tagNames: [] } },
      '本文'
    );
    expect(input).toMatchObject({
      title: null,
      publishedAt: null,
      sourceUrl: 'https://example.test/post/1'
    });
  });

  it('日時があれば公開日時はその瞬間（UTC）', () => {
    const input = buildCollectedArticleInput(
      {
        ...COLLECTED,
        payload: { ...COLLECTED.payload, releasedAt: '2026-03-05T23:52:41+09:00' }
      },
      '本文'
    );
    expect(input.publishedAt).toBe('2026-03-05T14:52:41.000Z');
  });

  it('日時だけで日付が無くても公開日時は入る', () => {
    const input = buildCollectedArticleInput(
      {
        ...COLLECTED,
        payload: { creators: [], tagNames: [], releasedAt: '2026-03-05T23:52:41+09:00' }
      },
      '本文'
    );
    expect(input.publishedAt).toBe('2026-03-05T14:52:41.000Z');
  });
});
