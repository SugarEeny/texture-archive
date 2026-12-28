import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type {
  BookmarkCarryItem,
  BookmarkCarryResult
} from '../../../server/helpers/bookmarkCarry/bookmarkCarryTypes';
import { TaskBookmarkResult } from './TaskBookmarkResult';
import { HistoryRow } from './HistoryRow';
import { createMockUploadTask } from '../../test-utils/mockUploadTask';

const item = (o: Partial<BookmarkCarryItem>): BookmarkCarryItem => ({
  contentId: 1,
  bookmarkId: 1,
  kind: 'point',
  fileIndex: 0,
  positionStart: 31,
  positionEnd: null,
  comment: 'ここで泣いた',
  outcome: 'delete',
  reason: 'hash_unmatched',
  ...o
});
const result = (o: Partial<BookmarkCarryResult> = {}): BookmarkCarryResult => ({
  carried: { sameName: 3, hash: 1, singleFile: 0 },
  deleted: 2,
  deletedItems: [
    item({ bookmarkId: 1 }),
    item({ bookmarkId: 2, positionStart: 40, comment: null })
  ],
  carriedItems: [item({ bookmarkId: 3, positionStart: 27, outcome: 'match', reason: 'hash' })],
  others: { carried: 5, deleted: 1 },
  ...o
});

describe('TaskBookmarkResult', () => {
  it('要約・内訳・削除した行・他のユーザーの分を出す', () => {
    render(<TaskBookmarkResult result={result()} kind='image' />);
    expect(screen.getByText('4 件を引き継ぎ、2 件を削除')).toBeInTheDocument();
    expect(screen.getByText('引き継ぎ: 同じ名前 3 ・ 絵で照合 1')).toBeInTheDocument();
    expect(screen.getByText('p.31「ここで泣いた」')).toBeInTheDocument();
    expect(screen.getByText('p.40')).toBeInTheDocument();
    expect(
      screen.getByText(/ほかのユーザーのブックマーク 引き継ぎ 5 ・ 削除 1/)
    ).toBeInTheDocument();
  });

  it('引き継いだ分は開閉で出し、上限で切られた分は「ほか N 件」', async () => {
    render(<TaskBookmarkResult result={result({ deleted: 5 })} kind='image' />);
    expect(screen.getByText('ほか 3 件')).toBeInTheDocument();
    expect(screen.queryByText(/p\.27/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '引き継いだ 4 件を表示' }));
    expect(screen.getByText(/p\.27/)).toBeInTheDocument();
    // 結果なので「決まる」（見込み）ではなく、決まった事実を体言止めで書く
    expect(screen.getByText('絵が一致')).toBeInTheDocument();
  });

  it('両方 0 なら何も描かない', () => {
    const { container } = render(
      <TaskBookmarkResult
        result={result({ carried: { sameName: 0, hash: 0, singleFile: 0 }, deleted: 0 })}
        kind='image'
      />
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe('HistoryRow のブックマーク要約', () => {
  const renderRow = (r: BookmarkCarryResult) =>
    render(
      <MemoryRouter>
        <ul>
          <HistoryRow
            task={createMockUploadTask({ status: 'completed' })}
            showUser={false}
            bookmarkResult={r}
          />
        </ul>
      </MemoryRouter>
    );

  it('削除ありは warning、削除 0 は muted で 3 行目に出す', () => {
    const { unmount } = renderRow(result());
    expect(screen.getByText('ブックマーク 4 件を引き継ぎ、2 件を削除')).toHaveClass('text-warning');
    unmount();
    renderRow(result({ deleted: 0 }));
    expect(screen.getByText('ブックマーク 4 件を引き継ぎ')).toHaveClass('text-muted-foreground');
  });
});
