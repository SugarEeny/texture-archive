import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ViewerBookmarkRowMeta } from './ViewerBookmarkRowMeta';
import { makeBookmarkEntry } from '../../../test-utils/makeBookmarkEntry';

const tags = [1, 2, 3].map((i) => ({ id: i, title: `タグ${i}` }));

describe('ViewerBookmarkRowMeta（音声向けの差し替え口）', () => {
  it('既定はタグ 2 つ + 「+N」で、SP では全部隠す・現在地は「表示中」', () => {
    render(<ViewerBookmarkRowMeta entry={makeBookmarkEntry({ tags })} selected={false} current />);
    expect(screen.getByText('タグ1')).toHaveClass('@max-3xl:hidden');
    expect(screen.getByText('タグ2')).toBeInTheDocument();
    expect(screen.getByText('+1')).toHaveClass('@max-3xl:hidden');
    expect(screen.getByText('表示中')).toBeInTheDocument();
  });

  it('maxTags=1 / narrowTags=first: 最初の 1 つは SP でも出し、「+N」は SP で隠す', () => {
    render(
      <ViewerBookmarkRowMeta
        entry={makeBookmarkEntry({ tags })}
        selected={false}
        current={false}
        maxTags={1}
        narrowTags='first'
      />
    );
    expect(screen.getByText('タグ1')).not.toHaveClass('@max-3xl:hidden');
    expect(screen.queryByText('タグ2')).toBeNull();
    expect(screen.getByText('+2')).toHaveClass('@max-3xl:hidden');
  });

  it('currentBadge で現在地の文字を差し替える', () => {
    render(
      <ViewerBookmarkRowMeta
        entry={makeBookmarkEntry()}
        selected={false}
        current
        currentBadge='再生中'
      />
    );
    expect(screen.getByText('再生中')).toBeInTheDocument();
    expect(screen.queryByText('表示中')).toBeNull();
  });

  it('track があれば 2 段目は「トラック名 · コメント」、コメントが無ければトラック名だけ', () => {
    const track = { title: '03 夜明けの坂道', durationMs: 252000 };
    const { rerender } = render(
      <ViewerBookmarkRowMeta
        entry={makeBookmarkEntry({ kind: 'audio', track, comment: 'サビ前のブレイク' })}
        selected={false}
        current={false}
      />
    );
    expect(screen.getByText('03 夜明けの坂道 · サビ前のブレイク')).toBeInTheDocument();
    rerender(
      <ViewerBookmarkRowMeta
        entry={makeBookmarkEntry({ kind: 'audio', track, comment: null })}
        selected={false}
        current={false}
      />
    );
    expect(screen.getByText('03 夜明けの坂道')).toBeInTheDocument();
  });

  it('曲単体（isWholeTrack）は時刻の文字の代わりに Bookmark アイコン（読み上げ名つき）', () => {
    render(
      <ViewerBookmarkRowMeta
        entry={makeBookmarkEntry({ kind: 'audio', label: '曲全体', isWholeTrack: true })}
        selected={false}
        current={false}
      />
    );
    expect(screen.getByRole('img', { name: '曲全体' })).toBeInTheDocument();
    expect(screen.queryByText('曲全体')).toBeNull();
  });
});
