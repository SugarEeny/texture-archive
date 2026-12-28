import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePageInfoDraft } from './usePageInfoDraft';
import type { PageAnnotation } from '../../services/api';
import type { ContentDetailBookmark } from '../../types/ui';

function makeBm(page: number, comment: string | null = null): ContentDetailBookmark {
  return {
    id: page * 10,
    fileIndex: 0,
    positionStart: page,
    positionEnd: null,
    comment,
    createdAt: ''
  };
}
function makeAnn(page: number, score: number | null = null): PageAnnotation {
  return { page, score, tags: [] };
}

describe('usePageInfoDraft', () => {
  it('open 時に annotation/bookmark から初期化される', () => {
    const { result } = renderHook(() =>
      usePageInfoDraft({
        open: true,
        annotation: makeAnn(5, 3),
        bookmark: makeBm(5, 'コメント')
      })
    );
    expect(result.current.score).toBe(3);
    expect(result.current.comment).toBe('コメント');
    expect(result.current.tags).toEqual([]);
  });

  it('annotation/bookmark が無ければ既定値（null / 空文字）で初期化される', () => {
    const { result } = renderHook(() =>
      usePageInfoDraft({ open: true, annotation: undefined, bookmark: undefined })
    );
    expect(result.current.score).toBeNull();
    expect(result.current.comment).toBe('');
    expect(result.current.tags).toEqual([]);
  });

  it('score を変更すると scoreModified が true になる', () => {
    const { result } = renderHook(() =>
      usePageInfoDraft({ open: true, annotation: makeAnn(5, null), bookmark: undefined })
    );
    expect(result.current.scoreModified).toBe(false);
    act(() => result.current.setScore(4));
    expect(result.current.score).toBe(4);
    expect(result.current.scoreModified).toBe(true);
  });

  it('comment を変更すると bookmarkModified が true になる', () => {
    const { result } = renderHook(() =>
      usePageInfoDraft({ open: true, annotation: undefined, bookmark: makeBm(5, '元') })
    );
    expect(result.current.bookmarkModified).toBe(false);
    act(() => result.current.setComment('変更後'));
    expect(result.current.bookmarkModified).toBe(true);
  });

  it('handleAddTag で未追加のタグを追加すると tagsModified が true になる', () => {
    const { result } = renderHook(() =>
      usePageInfoDraft({ open: true, annotation: makeAnn(5), bookmark: undefined })
    );
    expect(result.current.tagsModified).toBe(false);
    act(() =>
      result.current.handleAddTag({
        id: 10,
        name: 'テストタグ',
        primaryParentTitle: null,
        categoryId: null,
        parentIds: [],
        usageCount: 0,
        aliases: []
      })
    );
    expect(result.current.tags).toEqual([{ id: 10, name: 'テストタグ', primaryParentTitle: null }]);
    expect(result.current.tagsModified).toBe(true);
  });

  it('handleAddTag は同名タグを重複追加しない', () => {
    const { result } = renderHook(() =>
      usePageInfoDraft({ open: true, annotation: makeAnn(5), bookmark: undefined })
    );
    const tag = {
      id: 10,
      name: 'テストタグ',
      primaryParentTitle: null,
      categoryId: null,
      parentIds: [],
      usageCount: 0,
      aliases: []
    };
    act(() => result.current.handleAddTag(tag));
    act(() => result.current.handleAddTag(tag));
    expect(result.current.tags).toHaveLength(1);
  });

  it('resetScore/resetComment/resetTags で初期値に戻る', () => {
    const { result } = renderHook(() =>
      usePageInfoDraft({
        open: true,
        annotation: makeAnn(5, 3),
        bookmark: makeBm(5, '元コメント')
      })
    );
    act(() => {
      result.current.setScore(5);
      result.current.setComment('変更後');
      result.current.handleAddTag({
        id: 1,
        name: 'x',
        primaryParentTitle: null,
        categoryId: null,
        parentIds: [],
        usageCount: 0,
        aliases: []
      });
    });
    expect(result.current.scoreModified).toBe(true);
    expect(result.current.bookmarkModified).toBe(true);
    expect(result.current.tagsModified).toBe(true);

    act(() => result.current.resetScore());
    expect(result.current.score).toBe(3);
    expect(result.current.scoreModified).toBe(false);

    act(() => result.current.resetComment());
    expect(result.current.comment).toBe('元コメント');
    expect(result.current.bookmarkModified).toBe(false);

    act(() => result.current.resetTags());
    expect(result.current.tags).toEqual([]);
    expect(result.current.tagsModified).toBe(false);
  });

  it('open し直すと最新の annotation/bookmark で初期値が更新される', () => {
    const { result, rerender } = renderHook(
      (props: { open: boolean; annotation?: PageAnnotation; bookmark?: ContentDetailBookmark }) =>
        usePageInfoDraft(props),
      { initialProps: { open: true, annotation: makeAnn(5, 1), bookmark: undefined } }
    );
    expect(result.current.score).toBe(1);

    act(() => result.current.setScore(9));
    expect(result.current.score).toBe(9);

    // close のあいだに props が変わる（別ページを開く準備）
    rerender({ open: false, annotation: makeAnn(6, 2), bookmark: undefined });
    // open が false の間は同期されない
    expect(result.current.score).toBe(9);

    rerender({ open: true, annotation: makeAnn(6, 2), bookmark: undefined });
    expect(result.current.score).toBe(2);
    expect(result.current.scoreModified).toBe(false);
  });

  it('タグ削除で配列から該当エントリが除かれる', () => {
    const { result } = renderHook(() =>
      usePageInfoDraft({ open: true, annotation: makeAnn(5), bookmark: undefined })
    );
    act(() =>
      result.current.handleAddTag({
        id: 1,
        name: 'a',
        primaryParentTitle: null,
        categoryId: null,
        parentIds: [],
        usageCount: 0,
        aliases: []
      })
    );
    act(() =>
      result.current.handleAddTag({
        id: 2,
        name: 'b',
        primaryParentTitle: null,
        categoryId: null,
        parentIds: [],
        usageCount: 0,
        aliases: []
      })
    );
    expect(result.current.tags).toHaveLength(2);
    act(() => result.current.setTags((prev) => prev.filter((_, i) => i !== 0)));
    expect(result.current.tags).toEqual([{ id: 2, name: 'b', primaryParentTitle: null }]);
  });
});
