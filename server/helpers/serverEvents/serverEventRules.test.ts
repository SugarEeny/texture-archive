// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { serverEventFor } from './serverEventRules.js';

const cases: Array<[string, string, string | null]> = [
  // ブックマークリスト（全員宛て）。項目の追加・削除・並べ替えも出す。サイドバーの順と抜粋の同期は出さない
  ['POST', '/bookmark-lists', 'bookmarkLists'],
  ['PATCH', '/bookmark-lists/3', 'bookmarkLists'],
  ['DELETE', '/bookmark-lists/3/', 'bookmarkLists'],
  ['PUT', '/bookmark-lists/3/items/12', 'bookmarkLists'],
  ['DELETE', '/bookmark-lists/3/items/12', 'bookmarkLists'],
  ['PUT', '/bookmark-lists/3/reorder', 'bookmarkLists'],
  ['PUT', '/bookmark-lists/order', null],
  ['PUT', '/bookmark-lists/excerpts', null],
  ['GET', '/bookmark-lists/3/items/12', null],
  ['GET', '/bookmark-lists', null],
  // inbox 配下の書き込み
  ['POST', '/inbox/collected', 'inbox'],
  ['POST', '/inbox/collected/', 'inbox'],
  ['DELETE', '/inbox/collected/5', 'inbox'],
  ['POST', '/inbox/collected/batch-delete', 'inbox'],
  ['DELETE', '/inbox/publisher-profiles/5', 'inbox'],
  ['POST', '/inbox/publisher-profiles/batch-delete', 'inbox'],
  ['POST', '/inbox/creators/delete', 'inbox'],
  ['POST', '/inbox/apply', 'inbox'],
  ['POST', '/inbox/attach', 'inbox'],
  ['POST', '/inbox/plans/confirm', 'inbox'],
  ['POST', '/inbox/payments/skip', 'inbox'],
  ['POST', '/inbox/collected/5/files/stage', 'inbox'],
  ['DELETE', '/inbox/collected/5/pending-files', 'inbox'],
  // inbox の除外
  ['POST', '/inbox/uploads', null],
  ['PATCH', '/inbox/uploads/abc', null],
  ['HEAD', '/inbox/uploads/abc', null],
  ['POST', '/inbox/apply/plan', null],
  ['POST', '/inbox/apply/plan/', null],
  // 別のサイトで持っている作品の照会は POST だが何も書かない
  ['POST', '/inbox/owned-elsewhere', null],
  ['POST', '/inbox/owned-elsewhere/', null],
  ['POST', '/inbox/collected/batch-delete/preview', null],
  // 読み取り
  ['GET', '/inbox/counts', null],
  ['HEAD', '/inbox/collected', null],
  ['OPTIONS', '/inbox/collected', null],
  ['GET', '/contents', null],
  // inbox 外で件数が変わる経路
  ['POST', '/contents', 'inbox'],
  ['POST', '/contents/', 'inbox'],
  ['PUT', '/contents/12', 'inbox'],
  ['PUT', '/contents/12/article', 'inbox'],
  ['POST', '/contents/12/variants', 'inbox'],
  ['POST', '/contents/12/promote', 'inbox'],
  ['POST', '/contents/12/kind', 'inbox'],
  ['DELETE', '/contents/12/permanent', 'inbox'],
  ['POST', '/contents/batch-permanent', 'inbox'],
  ['POST', '/duplicates/merge', 'inbox'],
  ['DELETE', '/subscription-contracts/3', 'inbox'],
  ['DELETE', '/subscription-plans/3', 'inbox'],
  ['DELETE', '/platforms/3', 'inbox'],
  // 編集は採録一覧の「仮登録」の印を変えうる
  ['PUT', '/platforms/3', 'inbox'],
  // クリエイターの削除は対応表を道連れにし、統合は対応・反映先を付け替える（creators の件数が変わる）
  ['DELETE', '/creators/3', 'inbox'],
  ['POST', '/creators/merge', 'inbox'],
  // パブリッシャーの削除は対応表（CollectedSitePublisher）を道連れにし、統合は対応を付け替える（publishers の件数が変わる）
  ['DELETE', '/publishers/3', 'inbox'],
  ['POST', '/publishers/merge', 'inbox'],
  // プラットフォームの統合は受け皿を付け替え・捨てるので取り込みの件数が変わる
  ['POST', '/platforms/merge', 'inbox'],
  // 件数に関係しない書き込み
  ['POST', '/publishers/merge/preview', null],
  ['POST', '/platforms/merge/preview', null],
  ['POST', '/publishers', null],
  ['PUT', '/publishers/3', null],
  ['PUT', '/contents/12/progress', null],
  ['POST', '/contents/12/bookmarks', null],
  ['POST', '/duplicates/merge/preview', null],
  // 件数は覚えた対応だけで数え、名前の一致は数えないので、作成・改名では変わらない
  ['POST', '/creators/merge/preview', null],
  ['POST', '/creators', null],
  ['PUT', '/creators/3', null],
  ['POST', '/contents/12/finalize', null],
  ['PUT', '/settings/home', null]
];

describe('serverEventFor', () => {
  it.each(cases)('%s %s -> %s', (method, path, expected) => {
    expect(serverEventFor(method, path)).toBe(expected);
  });

  it('メソッドの大小文字を区別しない', () => {
    expect(serverEventFor('post', '/inbox/collected')).toBe('inbox');
  });
});
