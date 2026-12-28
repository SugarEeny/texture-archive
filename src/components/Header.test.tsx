import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import Header from './Header';

describe('Header', () => {
  it('centerContent なしでは中央コンテンツが存在しない', () => {
    render(<Header onMenuClick={vi.fn()} />);
    expect(screen.queryByTestId('header-center')).not.toBeInTheDocument();
  });

  it('centerContent が渡されると中央に表示される', () => {
    render(<Header onMenuClick={vi.fn()} centerContent={<span>中央コンテンツ</span>} />);
    expect(screen.getByTestId('header-center')).toBeInTheDocument();
    expect(screen.getByText('中央コンテンツ')).toBeInTheDocument();
  });

  it('leftContent は長いと畳めるよう、縮められる枠に入る（SP のパンくず）', () => {
    render(<Header onMenuClick={vi.fn()} leftContent={<span>左コンテンツ</span>} />);
    const left = screen.getByTestId('header-left');
    expect(left).toHaveClass('min-w-0', 'flex-1');
    expect(left.parentElement).toHaveClass('min-w-0', 'flex-1');
  });

  it('leftContent が渡されると左に表示される', () => {
    render(<Header onMenuClick={vi.fn()} leftContent={<span>左コンテンツ</span>} />);
    expect(screen.getByTestId('header-left')).toBeInTheDocument();
    expect(screen.getByText('左コンテンツ')).toBeInTheDocument();
  });

  it('centerContent ありの時、区切り線が表示される', () => {
    render(
      <Header
        onMenuClick={vi.fn()}
        centerContent={<span>中央コンテンツ</span>}
        rightContent={[<span key='r'>右</span>]}
      />
    );
    expect(screen.getByTestId('header-divider')).toBeInTheDocument();
  });

  it('centerContent なしの時、区切り線が表示されない', () => {
    render(<Header onMenuClick={vi.fn()} rightContent={[<span key='r'>右</span>]} />);
    expect(screen.queryByTestId('header-divider')).not.toBeInTheDocument();
  });

  it('centerContent があっても rightContent が空なら区切り線を表示しない', () => {
    render(<Header onMenuClick={vi.fn()} centerContent={<span>中央</span>} rightContent={[]} />);
    expect(screen.queryByTestId('header-divider')).not.toBeInTheDocument();
  });

  it('既定ではハンバーガーを表示する', () => {
    render(<Header onMenuClick={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'サイドバーを切り替え' })).toBeInTheDocument();
  });

  // ボトムタブバーが出ている間は「メニュー」タブが同じ役割を持つため、入口を二重に出さない
  it('showMenuButton=false ではハンバーガーを表示しない', () => {
    render(<Header onMenuClick={vi.fn()} showMenuButton={false} />);
    expect(screen.queryByRole('button', { name: 'サイドバーを切り替え' })).not.toBeInTheDocument();
  });

  // 320px・ボトムナビ無しでミニプレイヤーと切り替えボタンを中央に収めるため、狭い幅では余白を詰める
  it('ハンバーガーの右余白は lg 未満で 8px、lg 以上で 16px', () => {
    render(<Header onMenuClick={vi.fn()} />);
    const btn = screen.getByRole('button', { name: 'サイドバーを切り替え' });
    expect(btn).toHaveClass('mr-2', 'lg:mr-4');
    expect(btn).not.toHaveClass('mr-4');
  });

  describe('safe-area 対応', () => {
    it('header 要素に pt-[env(safe-area-inset-top)] クラスが付く（背景フルブリード）', () => {
      const { container } = render(<Header onMenuClick={vi.fn()} />);
      const header = container.querySelector('header');
      expect(header).toHaveClass('pt-[env(safe-area-inset-top)]');
    });

    it('コンテンツ行に style.paddingLeft / paddingRight が設定される（ボタンを safe-area 外へ）', () => {
      render(<Header onMenuClick={vi.fn()} />);
      const row = screen.getByTestId('header-content-row');
      expect(row.style.paddingLeft).toBeTruthy();
      expect(row.style.paddingRight).toBeTruthy();
    });
  });
});
