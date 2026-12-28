import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { BookmarkCarryPreviewResponse } from '../../../../server/helpers/bookmarkCarry/bookmarkCarryTypes';
import { ConfirmBookmarkCarry } from './ConfirmBookmarkCarry';
import { ConfirmWarnings } from './ConfirmWarnings';

const data: BookmarkCarryPreviewResponse = {
  items: [
    {
      contentId: 1,
      bookmarkId: 1,
      kind: 'point',
      fileIndex: 0,
      positionStart: 40,
      positionEnd: null,
      comment: null,
      outcome: 'delete',
      reason: 'no_counterpart'
    },
    {
      contentId: 1,
      bookmarkId: 2,
      kind: 'point',
      fileIndex: 0,
      positionStart: 27,
      positionEnd: null,
      comment: '扉の構図',
      outcome: 'match',
      reason: 'hash_candidate'
    }
  ],
  counts: { keep: 3, match: 1, delete: 1 },
  others: { keep: 1, match: 0, delete: 2 }
};

describe('ConfirmBookmarkCarry', () => {
  it('読み込み中・失敗は 1 行の文言', () => {
    const { rerender } = render(
      <ConfirmBookmarkCarry state='loading' kind='image' workThumb={null} />
    );
    expect(screen.getByText(/確かめています/)).toBeInTheDocument();
    rerender(<ConfirmBookmarkCarry state='error' kind='image' workThumb={null} />);
    expect(
      screen.getByText('ブックマークの行方を確かめられませんでした（更新はできます）')
    ).toBeInTheDocument();
  });

  it('消える → 絵で照合の順に行を出し、コメントが無ければ「コメントなし」', () => {
    render(<ConfirmBookmarkCarry state={{ data }} kind='image' workThumb={null} />);
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('p.40');
    expect(items[0]).toHaveTextContent('コメントなし');
    expect(items[0]).toHaveTextContent('消える');
    expect(items[1]).toHaveTextContent('扉の構図');
    expect(items[1]).toHaveTextContent('絵で照合');
    expect(screen.getByText(/ほかのユーザーのブックマーク 3 件/)).toBeInTheDocument();
  });

  it('ConfirmWarnings の bookmarkCarry は警告の中に出る', () => {
    render(
      <ConfirmWarnings
        warnings={{
          showWarnings: true,
          fileRebuild: { title: 'ファイルを再構築します', description: '説明' },
          slotDelete: null
        }}
        bookmarkCarry={<p>行方の枠</p>}
      />
    );
    expect(screen.getByRole('alert')).toHaveTextContent('行方の枠');
  });
});
