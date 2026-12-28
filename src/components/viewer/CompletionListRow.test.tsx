import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CompletionListRow } from './CompletionListRow';
import type { CompletionListResolved } from '../../types/ui';

const list: CompletionListResolved = {
  id: 'creator',
  name: '同じ作者の作品',
  relation: 'creator',
  items: [
    { id: 2, title: '2巻', thumbnailUrl: null, contentTypeId: 'manga', volNumber: 2 },
    {
      id: 3,
      title: '3巻',
      thumbnailUrl: '/api/media/3/thumbnail',
      contentTypeId: 'manga',
      volNumber: 3
    }
  ]
};

describe('CompletionListRow', () => {
  it('リスト名とアイテムのタイトルを表示する', () => {
    render(<CompletionListRow list={list} onCardClick={vi.fn()} />);
    expect(screen.getByText('同じ作者の作品')).toBeInTheDocument();
    expect(screen.getByText('2巻')).toBeInTheDocument();
    expect(screen.getByText('3巻')).toBeInTheDocument();
  });

  it('見出しに件数「2件」を出す', () => {
    render(<CompletionListRow list={list} onCardClick={vi.fn()} />);
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('同じ作者の作品');
    expect(screen.getByText('2件')).toBeInTheDocument();
  });

  it('カードクリックで onCardClick がそのアイテムで呼ばれる', () => {
    const onCardClick = vi.fn();
    render(<CompletionListRow list={list} onCardClick={onCardClick} />);
    fireEvent.click(screen.getByText('3巻'));
    expect(onCardClick).toHaveBeenCalledWith(list.items[1]);
  });

  it('thumbnailUrl が無いアイテムは種別プレースホルダーを表示する（壊れた画像アイコンにしない）', () => {
    render(<CompletionListRow list={list} onCardClick={vi.fn()} />);
    expect(screen.getByRole('img', { name: '画像' })).toBeInTheDocument();
  });

  it('thumbnailUrl があるアイテムは img を表示する', () => {
    render(<CompletionListRow list={list} onCardClick={vi.fn()} />);
    const img = screen.getByRole('img', { name: '3巻' });
    expect(img).toHaveAttribute('src', '/api/media/3/thumbnail');
  });
});
