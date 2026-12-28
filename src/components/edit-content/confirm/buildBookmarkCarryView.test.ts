import { describe, it, expect } from 'vitest';
import type {
  BookmarkCarryItem,
  BookmarkCarryPreviewResponse
} from '../../../../server/helpers/bookmarkCarry/bookmarkCarryTypes';
import { buildBookmarkCarryView, CARRY_REASON_LABEL } from './buildBookmarkCarryView';

const item = (o: Partial<BookmarkCarryItem>): BookmarkCarryItem => ({
  contentId: 1,
  bookmarkId: 1,
  kind: 'point',
  fileIndex: 0,
  positionStart: 3,
  positionEnd: null,
  comment: null,
  outcome: 'delete',
  reason: 'no_counterpart',
  ...o
});
const zero = { keep: 0, match: 0, delete: 0 };
const data = (o: Partial<BookmarkCarryPreviewResponse>): BookmarkCarryPreviewResponse => ({
  items: [],
  counts: zero,
  others: zero,
  ...o
});

describe('buildBookmarkCarryView', () => {
  it('消える → 絵で照合の順に並べ、理由を文言表から引く', () => {
    const v = buildBookmarkCarryView(
      data({
        items: [
          item({ bookmarkId: 1, outcome: 'match', reason: 'hash_candidate' }),
          item({ bookmarkId: 2, outcome: 'delete', reason: 'no_hash' })
        ],
        counts: { keep: 3, match: 1, delete: 1 }
      }),
      'image',
      null
    );
    expect(v.rows.map((r) => r.key)).toEqual([2, 1]);
    expect(v.rows[0].reason).toBe(CARRY_REASON_LABEL.no_hash);
    expect(v.summary).toBe('5 件 ・ 残る 3 ・ 絵で照合 1 ・ 消える 1');
    expect(v.rows[0].position).toBe('p.3');
  });

  it('脚注は「同じ名前・1 ファイル同士」で、照合が無ければ照合の説明を省く', () => {
    const base = data({ counts: { keep: 4, match: 0, delete: 0 } });
    expect(buildBookmarkCarryView(base, 'image', null).footnote).toBe(
      '残る 4 件（同じ名前・1 ファイル同士）はそのまま引き継ぎます。'
    );
    const withMatch = data({ counts: { keep: 4, match: 1, delete: 0 } });
    expect(buildBookmarkCarryView(withMatch, 'image', null).footnote).toContain('絵で照合');
  });

  it('残るものが 0 件なら「残る 0 件」の文を出さず、照合も無ければ脚注ごと出さない', () => {
    const onlyMatch = data({ counts: { keep: 0, match: 2, delete: 1 } });
    const footnote = buildBookmarkCarryView(onlyMatch, 'image', null).footnote;
    expect(footnote).not.toContain('残る');
    expect(footnote).toContain('絵で照合');
    const onlyDelete = data({ counts: { keep: 0, match: 0, delete: 3 } });
    expect(buildBookmarkCarryView(onlyDelete, 'image', null).footnote).toBeNull();
  });

  it('他のユーザーの分は 1 行にまとめる。無ければ null', () => {
    expect(buildBookmarkCarryView(data({}), 'image', null).others).toBeNull();
    const v = buildBookmarkCarryView(
      data({ others: { keep: 2, match: 1, delete: 3 } }),
      'image',
      null
    );
    expect(v.others).toBe('ほかのユーザーのブックマーク 6 件（残る 2 ・ 絵で照合 1 ・ 消える 3）');
    expect(v.empty).toBe(false);
  });

  it('小説の位置は「本文の位置」・曲単体は「ファイル全体」・コメントの空白は無しとして扱う', () => {
    const doc = buildBookmarkCarryView(
      data({ items: [item({ comment: '  ' })], counts: { keep: 0, match: 0, delete: 1 } }),
      'document',
      null
    );
    expect(doc.rows[0].position).toBe('本文の位置');
    expect(doc.rows[0].comment).toBeNull();
    const whole = buildBookmarkCarryView(
      data({ items: [item({ kind: 'file' })], counts: { keep: 0, match: 0, delete: 1 } }),
      'audio',
      '/t.jpg'
    );
    expect(whole.rows[0].position).toBe('ファイル全体');
    expect(whole.rows[0].thumbUrl).toBe('/t.jpg');
  });

  it('6 件以上は一覧のスクロール注記を出し、全部 0 なら empty', () => {
    const items = Array.from({ length: 6 }, (_, i) => item({ bookmarkId: i }));
    const v = buildBookmarkCarryView(
      data({ items, counts: { keep: 0, match: 0, delete: 6 } }),
      'image',
      null
    );
    expect(v.listNote).toBe('消える・絵で照合の 6 件を表示。');
    expect(buildBookmarkCarryView(data({}), 'image', null).empty).toBe(true);
  });
});
