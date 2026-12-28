import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { RelationRow } from './RelationRow';
import type { RelationValue, RelationWork } from '../../types/contentRelation';

const work: RelationWork = {
  id: 2,
  title: '挿絵集',
  thumbnailUrl: '/t.png',
  contentTypeId: 'image',
  platformName: 'X',
  volNumber: null,
  progressPercent: 45,
  isCompleted: false,
  uploadState: null
};

const owned: RelationValue = { role: 'illustration', note: '第 3 章の場面', work, external: null };

const unowned: RelationValue = {
  role: 'sequel',
  note: '月額プランで公開',
  work: null,
  external: { title: '第二話', url: 'https://example.com/102', host: 'example.com' }
};

describe('RelationRow', () => {
  it('役割・題名・進捗・形式とプラットフォーム・メモを出す', () => {
    render(<RelationRow relation={owned} />);
    expect(screen.getByText('挿絵')).toBeInTheDocument();
    expect(screen.getByText('挿絵集')).toBeInTheDocument();
    expect(screen.getByText('45%')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '45');
    expect(screen.getByText(/画像 · X/)).toBeInTheDocument();
    expect(screen.getByText('第 3 章の場面')).toBeInTheDocument();
  });

  it.each([
    [{ progressPercent: 0, isCompleted: false }, '未読'],
    [{ progressPercent: 100, isCompleted: true }, '読了']
  ])('進捗 %o は「%s」', (progress, label) => {
    render(<RelationRow relation={{ ...owned, work: { ...work, ...progress } }} />);
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it('compact は進捗を出さず、メモを 1 行に続ける', () => {
    render(<RelationRow relation={owned} variant='compact' />);
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.getByText('画像 · X · 第 3 章の場面')).toBeInTheDocument();
  });

  it('onOpenWork があれば本体を押して開ける', () => {
    const onOpen = vi.fn();
    render(<RelationRow relation={owned} onOpenWork={onOpen} />);
    fireEvent.click(screen.getByRole('button', { name: /挿絵集/ }));
    expect(onOpen).toHaveBeenCalledWith(work);
  });

  it('onOpenWork が無い所持の行は押せない', () => {
    render(<RelationRow relation={owned} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('未所持は外部リンクとして新しいタブで開く', () => {
    render(<RelationRow relation={unowned} />);
    const link = screen.getByRole('link', { name: /第二話/ });
    expect(link).toHaveAttribute('href', 'https://example.com/102');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByText('未所持 · example.com')).toBeInTheDocument();
    expect(screen.getByTestId('relation-thumb-external')).toBeInTheDocument();
  });

  it('http(s) 以外の URL はリンクにしない', () => {
    render(
      <RelationRow
        relation={{
          ...unowned,
          work: null,
          external: { title: '第二話', url: 'javascript:alert(1)', host: '' }
        }}
      />
    );
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText('第二話')).toBeInTheDocument();
  });

  it('右端に操作を差せる（本体のリンクの外に置く）', () => {
    render(<RelationRow relation={unowned} actions={<button type='button'>編集</button>} />);
    const action = screen.getByRole('button', { name: '編集' });
    expect(screen.getByRole('link')).not.toContainElement(action);
  });
});
