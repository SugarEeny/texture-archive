import { describe, expect, it, vi } from 'vitest';
import { buildFileRowSwipeActions } from './fileRowSwipeActions';

describe('buildFileRowSwipeActions', () => {
  it('サムネ → 再生 → 削除の順で、渡されたものだけ並べる', () => {
    const all = buildFileRowSwipeActions({
      name: 'a.mp4',
      onThumbnail: vi.fn(),
      onPlay: vi.fn(),
      onDelete: vi.fn()
    });
    expect(all.map((a) => a.key)).toEqual(['thumbnail', 'play', 'delete']);
    const some = buildFileRowSwipeActions({ name: 'a.mp4', onDelete: vi.fn() });
    expect(some.map((a) => a.key)).toEqual(['delete']);
    expect(buildFileRowSwipeActions({ name: 'a.mp4' })).toEqual([]);
  });

  it('aria-label にファイル名を含め、削除だけ destructive', () => {
    const actions = buildFileRowSwipeActions({
      name: 'cover.jpg',
      onThumbnail: vi.fn(),
      onPlay: vi.fn(),
      onDelete: vi.fn()
    });
    expect(actions.map((a) => a.label)).toEqual([
      'サムネイルに設定 cover.jpg',
      '再生 cover.jpg',
      '削除 cover.jpg'
    ]);
    expect(actions.map((a) => a.tone)).toEqual([undefined, undefined, 'destructive']);
  });

  it('onSelect は渡したハンドラを呼ぶ', () => {
    const onDelete = vi.fn();
    const [a] = buildFileRowSwipeActions({ name: 'x', onDelete });
    a.onSelect();
    expect(onDelete).toHaveBeenCalledTimes(1);
  });
});
