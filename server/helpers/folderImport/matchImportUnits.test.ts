import { describe, it, expect } from 'vitest';
import { groupImportUnits } from './groupImportUnits';
import { createImportMatcher, type ImportTarget } from './matchImportUnits';

const collected = (id: number, title: string, externalId: string | null = null): ImportTarget => ({
  contentId: null,
  collectedId: id,
  externalId,
  title,
  state: 'open'
});
const content = (id: number, title: string, over: Partial<ImportTarget> = {}): ImportTarget => ({
  contentId: id,
  collectedId: null,
  externalId: null,
  title,
  state: 'open',
  ...over
});

function match(
  folderName: string,
  targets: ImportTarget[],
  files = ['1.jpg'],
  options?: Parameters<typeof createImportMatcher>[1]
) {
  const matcher = createImportMatcher(targets, options);
  const { units } = groupImportUnits(
    files.map((f) => ({ relPath: `${folderName}/${f}`, size: 1, mtimeMs: 1 })),
    { unit: 'folder', contentTypeId: 'manga', resolveKnownId: matcher.resolveKnownId }
  );
  return matcher.match(units[0]);
}

describe('照合 - ID', () => {
  it('採録の ID に一致する', () => {
    expect(match('98765432', [collected(5, '星屑の図書館', '98765432')])).toMatchObject({
      kind: 'id',
      target: { collectedId: 5 },
      reviewReason: null
    });
  });

  it('ID の大文字小文字は区別しない', () => {
    expect(match('rj01234567', [collected(5, '星屑', 'RJ01234567')])).toMatchObject({
      kind: 'id',
      target: { collectedId: 5 }
    });
  });

  it('題名の取れていない採録に当たったら、確認の印を付ける', () => {
    const r = match('98765432', [collected(5, '', '98765432')]);
    expect(r.kind).toBe('id');
    expect(r.reviewReason).toMatch(/題名/);
  });

  it('ファイルのある作品なら登録済み', () => {
    const t = content(9, '星屑の図書館', { externalId: '98765432', state: 'hasFiles' });
    expect(match('98765432', [t])).toMatchObject({ kind: 'registered', target: { contentId: 9 } });
  });

  // 外部 ID の一意制約はゴミ箱の作品とも衝突するので、作ろうとすると失敗する
  it('ゴミ箱の作品なら、理由を付けて取り込めないにする', () => {
    const t = content(9, '星屑の図書館', { externalId: '98765432', state: 'trashed' });
    const r = match('98765432', [t]);
    expect(r.kind).toBe('blocked');
    expect(r.reviewReason).toMatch(/ゴミ箱/);
  });

  // ID が違えば別の作品なので、題名が似ていても候補にしない
  it('読めた ID が採録にも作品にも無ければ採録待ち', () => {
    const r = match('98765432_星屑の図書館', [collected(5, '星屑の図書館', '11112222')]);
    expect(r).toMatchObject({ kind: 'waiting', target: null, candidates: [] });
  });
});

// 画面の説明は「選ばないと、題名だけで照合します」。ID が読めただけで採録待ちに落とさない
describe('照合 - プラットフォームを選んでいないとき', () => {
  const matchByTitleOnly = (name: string) =>
    match(name, [collected(5, '星屑の図書館')], ['1.jpg'], { canMatchById: false });

  it('ID らしい番号が付いていても、題名で照合する', () => {
    expect(matchByTitleOnly('98765432_星屑の図書館')).toMatchObject({
      kind: 'title',
      target: { collectedId: 5 }
    });
    expect(matchByTitleOnly('98765432_星屑の図書館と司書')).toMatchObject({
      kind: 'similar',
      candidates: [{ collectedId: 5 }]
    });
  });

  it.each(['98765432', '98765432_海辺のねこ'])(
    '題名で見つからなければ、読めた ID を残して採録待ちにする（%s）',
    (name) => {
      expect(matchByTitleOnly(name)).toMatchObject({ kind: 'waiting', target: null });
    }
  );

  it('ID の無い名前は、これまでどおり候補なしにする', () => {
    expect(matchByTitleOnly('海辺のねこ').kind).toBe('none');
  });
});

describe('照合 - 題名が一致', () => {
  it('表記のゆれを吸収して 1 件に決まる', () => {
    expect(match('星屑のトショカン　第２巻', [collected(5, '星屑のとしょかん 2')])).toMatchObject({
      kind: 'title',
      target: { collectedId: 5 }
    });
  });

  it('先頭の並べ替え番号を外して一致する', () => {
    expect(match('01 星屑の図書館', [collected(5, '星屑の図書館')]).kind).toBe('title');
  });

  it('数字で始まる正しい題名とも一致する', () => {
    expect(match('100 の質問', [collected(5, '100の質問')])).toMatchObject({
      kind: 'title',
      target: { collectedId: 5 }
    });
  });

  it('同じ題名が 2 件あれば決めずに、両方を候補に出す', () => {
    const r = match('星屑の図書館', [collected(5, '星屑の図書館'), content(9, '星屑の図書館')]);
    expect(r.kind).toBe('similar');
    expect(r.target).toBeNull();
    expect(r.candidates).toHaveLength(2);
  });

  it('ファイルのある作品なら登録済み', () => {
    const t = content(9, '星屑の図書館', { state: 'hasFiles' });
    expect(match('星屑の図書館', [t]).kind).toBe('registered');
  });
});

describe('照合 - 題名が似ている', () => {
  it('候補を近い順に 3 件まで出し、相手は決めない', () => {
    const r = match('星屑の図書館と司書', [
      collected(1, '星屑の図書館'),
      collected(2, '星屑の図書館と司書たち'),
      collected(3, '星屑の図書館の司書'),
      collected(4, '星屑の図書館と夜'),
      collected(5, '海辺のねこ')
    ]);
    expect(r).toMatchObject({ kind: 'similar', target: null });
    expect(r.candidates).toHaveLength(3);
    expect(r.candidates[0].collectedId).toBe(2);
  });

  it('巻数が片方にしか無ければ、一致でなく候補にする', () => {
    expect(match('星屑の図書館', [collected(5, '星屑の図書館 第1巻')])).toMatchObject({
      kind: 'similar',
      candidates: [{ collectedId: 5 }]
    });
  });

  it('巻数が違うものは、一致にも候補にもしない', () => {
    expect(match('星屑の図書館 第2巻', [collected(5, '星屑の図書館 第1巻')]).kind).toBe('none');
  });

  it('ゴミ箱の作品とファイルのある作品は候補に出さない', () => {
    const r = match('星屑の図書館と司書', [
      content(1, '星屑の図書館と司書たち', { state: 'trashed' }),
      content(2, '星屑の図書館の司書', { state: 'hasFiles' })
    ]);
    expect(r).toMatchObject({ kind: 'none', candidates: [] });
  });
});

describe('照合 - 人の確認に回すもの', () => {
  it('取り込めない構成なら、相手を探さずに理由を返す', () => {
    const r = match('98765432', [collected(5, '星屑', '98765432')], ['1.jpg', '奥付.txt']);
    expect(r.kind).toBe('blocked');
    expect(r.reviewReason).toMatch(/奥付\.txt/);
  });

  it('ID が 2 つ読めたら、ID では決めない', () => {
    const r = match('11112222_98765432', [
      collected(1, 'あ', '11112222'),
      collected(2, 'い', '98765432')
    ]);
    expect(r).toMatchObject({ kind: 'none', target: null });
    expect(r.reviewReason).toMatch(/ID/);
  });
});
