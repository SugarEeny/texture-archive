import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CreatorDetailHeader } from './CreatorDetailHeader';

const base = {
  name: 'ICHIZEN-RYUU',
  meta: '支払先 ID ryuu613 ・ pixivFANBOX ・ 最終受信 2026-10-12'
};

describe('CreatorDetailHeader', () => {
  it('PC は名前の見出し・meta 行・カバーと出所のタグを出す', () => {
    render(
      <CreatorDetailHeader
        {...base}
        images={{
          icon: { url: '/icon.png', source: 'received' },
          cover: { url: '/cover.webp', source: 'master' }
        }}
        variant='pc'
      />
    );
    expect(screen.getByRole('heading', { level: 2, name: 'ICHIZEN-RYUU' })).toBeInTheDocument();
    expect(screen.getByText(base.meta)).toBeInTheDocument();
    const cover = screen.getByTestId('creator-header-cover');
    expect(cover.querySelector('img')).toHaveAttribute('src', '/cover.webp');
    expect(cover).toHaveTextContent('マスタ');
    expect(screen.getByTestId('creator-header-icon')).toHaveAttribute('src', '/icon.png');
  });

  it('届いた画像には「届いた」のタグを付ける', () => {
    render(
      <CreatorDetailHeader
        {...base}
        images={{ icon: null, cover: { url: '/c.webp', source: 'received' } }}
        variant='pc'
      />
    );
    expect(screen.getByTestId('creator-header-cover')).toHaveTextContent('届いた');
  });

  it('画像が無ければ頭文字の丸を出し、カバーの領域は出さない', () => {
    render(
      <CreatorDetailHeader
        {...base}
        name='カントク'
        images={{ icon: null, cover: null }}
        variant='pc'
      />
    );
    expect(screen.queryByTestId('creator-header-icon')).toBeNull();
    expect(screen.getByText('カ')).toBeInTheDocument();
    expect(screen.queryByTestId('creator-header-cover')).toBeNull();
    expect(screen.queryByText('カバーなし')).toBeNull();
  });

  it('カバーは 3:1 の全幅で、メタ行の上に置く', () => {
    render(
      <CreatorDetailHeader
        {...base}
        images={{ icon: null, cover: { url: '/c.webp', source: 'received' } }}
        variant='pc'
      />
    );
    const cover = screen.getByTestId('creator-header-cover');
    expect(cover).toHaveClass('aspect-[3/1]');
    expect(
      cover.compareDocumentPosition(screen.getByText(base.meta)) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('SP は名前を出さない（上部バーが出す）が、アイコン・meta・カバーは出す', () => {
    render(
      <CreatorDetailHeader
        {...base}
        images={{
          icon: { url: '/icon.png', source: 'master' },
          cover: { url: '/c.webp', source: 'master' }
        }}
        variant='sp'
      />
    );
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
    expect(screen.getByTestId('creator-header-icon')).toBeInTheDocument();
    expect(screen.getByText(base.meta)).toBeInTheDocument();
    expect(screen.getByTestId('creator-header-cover')).toHaveClass('aspect-[3/1]');
  });

  it('onDelete があれば削除ボタンを出し、押すと要求する', async () => {
    const onDelete = vi.fn();
    render(
      <CreatorDetailHeader
        {...base}
        images={{ icon: null, cover: null }}
        variant='pc'
        onDelete={onDelete}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: '届いたプラン・プロフィールを削除' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('onDelete が無ければ削除ボタンを出さない', () => {
    render(<CreatorDetailHeader {...base} images={{ icon: null, cover: null }} variant='pc' />);
    expect(screen.queryByRole('button', { name: /削除/ })).toBeNull();
  });
});
