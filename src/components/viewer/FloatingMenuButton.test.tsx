import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { FloatingMenuButton } from './FloatingMenuButton';

describe('FloatingMenuButton', () => {
  it('ラベルテキストを描画する', () => {
    render(<FloatingMenuButton icon={<span>icon</span>} label='ページ一覧' />);
    expect(screen.getByText('ページ一覧')).toBeInTheDocument();
  });

  it('title を省略すると label が title 属性になる', () => {
    render(<FloatingMenuButton icon={<span>icon</span>} label='ページ一覧' />);
    expect(screen.getByTitle('ページ一覧')).toBeInTheDocument();
  });

  it('title を渡すとその値が title 属性になる', () => {
    render(
      <FloatingMenuButton
        icon={<span>icon</span>}
        label='ページ情報'
        title='ページ情報（ブックマーク・評価・タグ）'
      />
    );
    expect(screen.getByTitle('ページ情報（ブックマーク・評価・タグ）')).toBeInTheDocument();
  });

  it('onClick を渡してクリックすると呼ばれる', () => {
    const onClick = vi.fn();
    render(<FloatingMenuButton icon={<span>icon</span>} label='ページ一覧' onClick={onClick} />);
    fireEvent.click(screen.getByTitle('ページ一覧'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('className を渡すと追加される', () => {
    render(<FloatingMenuButton icon={<span>icon</span>} label='テスト' className='text-sky-400' />);
    const btn = screen.getByTitle('テスト');
    expect(btn).toHaveClass('text-sky-400');
  });

  it('FLOATING_ICON の標準色クラスが適用される', () => {
    render(<FloatingMenuButton icon={<span>icon</span>} label='テスト' />);
    const btn = screen.getByTitle('テスト');
    expect(btn).toHaveClass('text-neutral-900');
  });

  it('iconOnly=true のときラベルテキストは DOM に存在しない', () => {
    render(<FloatingMenuButton icon={<span>icon</span>} label='テスト' iconOnly />);
    expect(screen.queryByText('テスト')).not.toBeInTheDocument();
  });

  it('iconOnly=true でも title 属性は label の値になる', () => {
    render(<FloatingMenuButton icon={<span>icon</span>} label='テスト' iconOnly />);
    expect(screen.getByTitle('テスト')).toBeInTheDocument();
  });

  it('iconOnly=false（デフォルト）のときラベルテキストは DOM に存在する', () => {
    render(<FloatingMenuButton icon={<span>icon</span>} label='テスト' />);
    expect(screen.getByText('テスト')).toBeInTheDocument();
  });
});
