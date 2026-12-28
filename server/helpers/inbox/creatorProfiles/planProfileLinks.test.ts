import { describe, expect, it } from 'vitest';
import { planProfileLinks } from './planProfileLinks';

const A = 'https://a.example/';
const B = 'https://b.example/';
const C = 'https://c.example/';

const run = (over: Partial<Parameters<typeof planProfileLinks>[0]>) =>
  planProfileLinks({
    incoming: [],
    reflected: { creatorId: 1, urls: [] },
    targetCreatorId: 1,
    existing: [],
    ...over
  });

describe('planProfileLinks', () => {
  it('新しい URL だけを incoming の順に足す', () => {
    const r = run({ incoming: [A, B] });
    expect(r.toAdd).toEqual([
      { url: A, sortOrder: 0 },
      { url: B, sortOrder: 1 }
    ]);
    expect(r.nextReflected).toEqual([A, B]);
  });

  it('覚えた集合にある URL は（人が消していても）足さない', () => {
    const r = run({ incoming: [A, B], reflected: { creatorId: 1, urls: [A] } });
    expect(r.toAdd).toEqual([{ url: B, sortOrder: 0 }]);
    expect(r.nextReflected).toEqual([A, B]);
  });

  it('existing にある URL は足さないが nextReflected に入る', () => {
    const r = run({ incoming: [A, B], existing: [{ url: A, sortOrder: 0 }] });
    expect(r.toAdd).toEqual([{ url: B, sortOrder: 1 }]);
    expect(r.nextReflected).toEqual([A, B]);
  });

  it('existing の正規化差（ホスト名の大文字・スキーム無し）でも一致とみなす', () => {
    const r = run({
      incoming: [A, B],
      existing: [
        { url: 'HTTPS://A.Example/', sortOrder: 0 },
        { url: 'b.example', sortOrder: 1 }
      ]
    });
    expect(r.toAdd).toEqual([]);
  });

  it('付け替え後は覚えた集合を無視して足す', () => {
    const r = run({
      incoming: [A, B],
      reflected: { creatorId: 9, urls: [A, C] },
      targetCreatorId: 1
    });
    expect(r.toAdd.map((x) => x.url)).toEqual([A, B]);
    expect(r.nextReflected).toEqual([A, B]);
  });

  it('反映先が未設定（null）でも覚えた集合を無視する', () => {
    const r = run({ incoming: [A], reflected: { creatorId: null, urls: [A] } });
    expect(r.toAdd).toEqual([{ url: A, sortOrder: 0 }]);
  });

  it('sortOrder は既存の最大 + 1 から（非連続でも）', () => {
    const r = run({
      incoming: [A],
      existing: [
        { url: C, sortOrder: 5 },
        { url: B, sortOrder: 2 }
      ]
    });
    expect(r.toAdd).toEqual([{ url: A, sortOrder: 6 }]);
  });

  it('サイトから消えた URL は何もせず nextReflected に残る', () => {
    const r = run({ incoming: [B], reflected: { creatorId: 1, urls: [A, C] } });
    expect(r.toAdd).toEqual([{ url: B, sortOrder: 0 }]);
    expect(r.nextReflected).toEqual([A, C, B]);
  });

  it('incoming が空なら何も足さず nextReflected は覚えた集合のまま', () => {
    const r = run({ incoming: [], reflected: { creatorId: 1, urls: [A, B] } });
    expect(r.toAdd).toEqual([]);
    expect(r.nextReflected).toEqual([A, B]);
  });
});
