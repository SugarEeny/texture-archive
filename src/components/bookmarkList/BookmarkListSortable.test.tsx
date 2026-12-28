import { describe, it, expect, vi } from 'vitest';
import type { DragEndEvent } from '@dnd-kit/core';
import { render } from '@testing-library/react';
import { BookmarkListSortable } from './BookmarkListSortable';
import { buildBookmarkListEntries } from './bookmarkListEntry';
import {
  createMockBookmarkListDetail,
  createMockBookmarkListItem
} from '../../test-utils/mockBookmarkListDetail';

// jsdom ではポインタのドラッグを再現できないので、DndContext の onDragEnd を横取りして呼ぶ
let dragEnd: ((e: DragEndEvent) => void) | undefined;
vi.mock('@dnd-kit/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@dnd-kit/core')>();
  return {
    ...actual,
    DndContext: ({
      onDragEnd,
      children
    }: {
      onDragEnd: (e: DragEndEvent) => void;
      children: React.ReactNode;
    }) => {
      dragEnd = onDragEnd;
      return <>{children}</>;
    }
  };
});

const entries = buildBookmarkListEntries(
  createMockBookmarkListDetail({
    items: [1, 2, 3].map((n) => createMockBookmarkListItem({ bookmarkId: n }))
  })
);

describe('BookmarkListSortable', () => {
  it('子をそのまま描く（並べ替えの文脈だけを足す）', () => {
    const { getByText } = render(
      <BookmarkListSortable entries={entries} onMove={vi.fn()}>
        <p>中身</p>
      </BookmarkListSortable>
    );
    expect(getByText('中身')).toBeInTheDocument();
  });

  const end = (active: number, over: number | null) =>
    dragEnd!({ active: { id: active }, over: over == null ? null : { id: over } } as DragEndEvent);

  it('ドロップすると全件の添字で onMove を呼ぶ', () => {
    const onMove = vi.fn();
    render(
      <BookmarkListSortable entries={entries} onMove={onMove}>
        <p>x</p>
      </BookmarkListSortable>
    );
    end(1, 3);
    expect(onMove).toHaveBeenCalledWith(0, 2);
  });

  it('同じ位置・外へのドロップでは呼ばない', () => {
    const onMove = vi.fn();
    render(
      <BookmarkListSortable entries={entries} onMove={onMove}>
        <p>x</p>
      </BookmarkListSortable>
    );
    end(2, 2);
    end(2, null);
    expect(onMove).not.toHaveBeenCalled();
  });
});
