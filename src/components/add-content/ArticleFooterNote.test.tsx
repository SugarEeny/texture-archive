import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ArticleFooterNote } from './ArticleFooterNote';

describe('ArticleFooterNote', () => {
  it('未保存が無ければ追加ページの案内', () => {
    render(<ArticleFooterNote unsaved={false} />);
    expect(screen.getByText('作品の追加時に、記事もまとめて保存されます')).toBeInTheDocument();
  });

  it('未保存があれば印を出し、案内は出さない', () => {
    render(<ArticleFooterNote unsaved />);
    expect(screen.getByText('未保存の変更あり')).toBeInTheDocument();
    expect(screen.queryByText(/まとめて保存/)).toBeNull();
  });
});
