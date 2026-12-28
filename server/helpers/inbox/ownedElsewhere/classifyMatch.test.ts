import { describe, expect, it } from 'vitest';
import {
  MAX_MATCHES,
  classify,
  mergeVerdicts,
  rankMatches,
  type MatchSignals,
  type Verdict
} from './classifyMatch';
import { titleInfo, type TitleInfo } from './titleCompare';

const none: MatchSignals = { linked: false, publisher: false, creator: false };
const sig = (p: Partial<MatchSignals>): MatchSignals => ({ ...none, ...p });
const info = (key: string, stem: string, volume: string | null = null): TitleInfo => ({
  key,
  stem,
  volume
});

describe('classify', () => {
  it('巻数違いは publisher 一致でも null', () => {
    expect(
      classify(titleInfo('作品 vol.1'), titleInfo('作品 vol.2'), sig({ publisher: true }))
    ).toBeNull();
  });
  it('総集編付きと単話は match にならない（類似度次第で candidate）', () => {
    const v = classify(
      titleInfo('魔女の旅'),
      titleInfo('魔女の旅 総集編'),
      sig({ publisher: true })
    );
    expect(v?.confidence).toBe('candidate');
    expect(v?.reasons).toEqual(['publisher', 'similarTitle']);
  });
  it('key 一致 + publisher は match', () => {
    const v = classify(
      titleInfo('魔女の旅'),
      titleInfo('【新作】魔女の旅'),
      sig({ publisher: true, creator: true })
    );
    expect(v).toMatchObject({
      confidence: 'match',
      reasons: ['publisher', 'creator', 'title'],
      score: 1
    });
  });
  it('key 一致のみは candidate', () => {
    expect(classify(titleInfo('魔女の旅'), titleInfo('魔女の旅'), none)).toMatchObject({
      confidence: 'candidate',
      reasons: ['title']
    });
  });
  it('key 一致 + creator は candidate [creator, title]', () => {
    const v = classify(titleInfo('魔女の旅'), titleInfo('魔女の旅'), sig({ creator: true }));
    expect(v).toMatchObject({ confidence: 'candidate', reasons: ['creator', 'title'] });
  });
  it('creator + 類似度 0.6 以上は candidate、未満は null', () => {
    const q = info('魔女の旅', '魔女の旅');
    expect(classify(q, info('魔女の旅路', '魔女の旅路'), sig({ creator: true }))).toMatchObject({
      confidence: 'candidate',
      reasons: ['creator', 'similarTitle']
    });
    expect(
      classify(q, info('猫と学校の日常', '猫と学校の日常'), sig({ creator: true }))
    ).toBeNull();
  });
  it('信号が無ければ類似度が高くても null', () => {
    expect(
      classify(info('魔女の旅', '魔女の旅'), info('魔女の旅路', '魔女の旅路'), none)
    ).toBeNull();
  });
  it('linked は巻数違いでも match で先頭が linked', () => {
    const v = classify(
      titleInfo('作品 上'),
      titleInfo('作品 vol.1'),
      sig({ linked: true, publisher: true })
    );
    expect(v?.confidence).toBe('match');
    expect(v?.reasons[0]).toBe('linked');
    expect(v?.reasons).toContain('publisher');
  });
  it('query.key が空なら key 一致扱いにしない', () => {
    expect(classify(info('', ''), info('', ''), sig({ publisher: true }))).toBeNull();
  });
});

const v = (
  confidence: Verdict['confidence'],
  reasons: Verdict['reasons'],
  score = 0.5
): Verdict => ({
  confidence,
  reasons,
  score
});

describe('mergeVerdicts', () => {
  it('強い方・和集合・大きい score', () => {
    expect(
      mergeVerdicts(v('candidate', ['title'], 1), v('match', ['linked', 'creator'], 0.7))
    ).toEqual({
      confidence: 'match',
      reasons: ['linked', 'creator', 'title'],
      score: 1
    });
  });
});

describe('rankMatches', () => {
  it('match → linked → reasons 数 → score → id 降順', () => {
    const items = [
      { id: 1, verdict: v('candidate', ['title', 'creator'], 1) },
      { id: 2, verdict: v('match', ['publisher', 'title'], 0.9) },
      { id: 3, verdict: v('match', ['linked'], 0.1) },
      { id: 4, verdict: v('match', ['publisher', 'title'], 0.95) },
      { id: 5, verdict: v('match', ['publisher', 'title'], 0.9) }
    ];
    expect(rankMatches(items).map((i) => i.id)).toEqual([3, 4, 5, 2, 1]);
  });
  it('並べてから切る（最良が末尾でも残る）', () => {
    const items = Array.from({ length: 12 }, (_, i) => ({
      id: i + 1,
      verdict: v('candidate', ['title'], 0.5)
    }));
    items.push({ id: 99, verdict: v('match', ['linked'], 1) });
    const out = rankMatches(items);
    expect(out).toHaveLength(MAX_MATCHES);
    expect(out[0].id).toBe(99);
  });
});
