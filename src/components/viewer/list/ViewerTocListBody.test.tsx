import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ViewerTocListBody } from './ViewerTocListBody';
import type { ComicInfoTocEntry } from '../../../types/comicInfo';

const toc: ComicInfoTocEntry[] = [
  { page: 1, title: '第1話' },
  { page: 20, title: '第2話' },
  { page: 45, title: '第3話' }
];

const onGoto = vi.fn();
const onClose = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
});

describe('ViewerTocListBody', () => {
  it('章のタイトルとページ番号を一覧表示する', () => {
    render(<ViewerTocListBody toc={toc} currentPage={1} onGoto={onGoto} onClose={onClose} />);

    expect(screen.getByText('第1話')).toBeInTheDocument();
    expect(screen.getByText('第2話')).toBeInTheDocument();
    expect(screen.getByText('45')).toBeInTheDocument();
  });

  it('章をクリックするとそのページへジャンプして閉じる', () => {
    render(<ViewerTocListBody toc={toc} currentPage={1} onGoto={onGoto} onClose={onClose} />);

    fireEvent.click(screen.getByText('第2話'));

    expect(onGoto).toHaveBeenCalledExactlyOnceWith(20);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('現在ページを含む章のボタンに aria-current が付く', () => {
    render(<ViewerTocListBody toc={toc} currentPage={30} onGoto={onGoto} onClose={onClose} />);

    const current = screen.getByRole('button', { current: true });
    expect(current).toHaveTextContent('第2話');
  });

  it('目次が空なら空表示を出す', () => {
    render(<ViewerTocListBody toc={[]} currentPage={1} onGoto={onGoto} onClose={onClose} />);

    expect(screen.getByText('目次はありません')).toBeInTheDocument();
  });

  it('順不同の目次でもページ昇順で並べる', () => {
    const shuffled: ComicInfoTocEntry[] = [
      { page: 45, title: '第3話' },
      { page: 1, title: '第1話' },
      { page: 20, title: '第2話' }
    ];
    render(<ViewerTocListBody toc={shuffled} currentPage={1} onGoto={onGoto} onClose={onClose} />);

    const titles = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(titles).toEqual(['第1話1', '第2話20', '第3話45']);
  });
});
