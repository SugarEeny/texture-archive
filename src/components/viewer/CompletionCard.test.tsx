import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CompletionCard } from './CompletionCard';
import type { CompletionListItem } from '../../types/ui';

const names = new Map([['manga', 'マンガ']]);
const item: CompletionListItem = {
  id: 2,
  title: '作品名',
  thumbnailUrl: null,
  contentTypeId: 'manga',
  volNumber: 2
};

describe('CompletionCard', () => {
  it('巻数があれば「第2巻」、無ければ形式名をラベルに出す', () => {
    const { rerender } = render(
      <CompletionCard item={item} contentTypeNames={names} onClick={vi.fn()} />
    );
    expect(screen.getByText('第2巻')).toBeInTheDocument();
    rerender(
      <CompletionCard
        item={{ ...item, volNumber: null }}
        contentTypeNames={names}
        onClick={vi.fn()}
      />
    );
    expect(screen.getByText('マンガ')).toBeInTheDocument();
  });

  it('題を出す', () => {
    render(<CompletionCard item={item} contentTypeNames={names} onClick={vi.fn()} />);
    expect(screen.getByText('作品名')).toBeInTheDocument();
  });

  it('非対応形式だけ「詳細ページで開く」を出し、暗くはしない', () => {
    const { rerender, container } = render(
      <CompletionCard item={item} contentTypeNames={names} onClick={vi.fn()} />
    );
    expect(screen.queryByText('詳細ページで開く')).not.toBeInTheDocument();
    rerender(
      <CompletionCard
        item={{ ...item, contentTypeId: 'zzz' }}
        contentTypeNames={names}
        onClick={vi.fn()}
      />
    );
    expect(screen.getByText('詳細ページで開く')).toBeInTheDocument();
    expect(container.querySelector('.opacity-60')).toBeNull();
  });

  it('サムネ無しはプレースホルダー、有りは img', () => {
    const { rerender } = render(
      <CompletionCard item={item} contentTypeNames={names} onClick={vi.fn()} />
    );
    expect(screen.getByRole('img', { name: '画像' })).toBeInTheDocument();
    rerender(
      <CompletionCard
        item={{ ...item, thumbnailUrl: '/t.jpg' }}
        contentTypeNames={names}
        onClick={vi.fn()}
      />
    );
    expect(screen.getByRole('img', { name: '作品名' })).toHaveAttribute('src', '/t.jpg');
  });

  it('押すと onClick', () => {
    const onClick = vi.fn();
    render(<CompletionCard item={item} contentTypeNames={names} onClick={onClick} />);
    fireEvent.click(screen.getByRole('button'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
