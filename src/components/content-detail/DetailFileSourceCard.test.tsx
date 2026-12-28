import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { DetailFileSourceCard } from './DetailFileSourceCard';

const renderCard = (fileSource: { id: number; title: string }) =>
  render(
    <MemoryRouter>
      <DetailFileSourceCard fileSource={fileSource} />
    </MemoryRouter>
  );

describe('DetailFileSourceCard', () => {
  it('どの作品の実体を参照しているかを示す', () => {
    renderCard({ id: 42, title: '〇〇（DLsite版）' });
    expect(screen.getByText('〇〇（DLsite版）')).toBeInTheDocument();
  });

  // 形は空状態と同じ（§7.8）。何が無いかと、次の一手を出す
  it('参照先を開く導線を置く', () => {
    renderCard({ id: 42, title: '〇〇' });
    expect(screen.getByRole('link', { name: '参照先を開く' })).toHaveAttribute(
      'href',
      '/contents/42'
    );
    expect(screen.getByText('〇〇')).toBeInTheDocument();
  });

  it('カードで囲わない（§7.7.2）', () => {
    const { container } = renderCard({ id: 42, title: '〇〇' });
    expect(container.querySelector('.bg-card')).toBeNull();
  });

  it('読書位置が参照先に記録されることを伝える', () => {
    // 借り手で読んでも進捗がこちらに残らないので、先に伝えておく
    renderCard({ id: 42, title: '〇〇' });
    expect(screen.getByText(/ブックマークも参照先に記録/)).toBeInTheDocument();
  });
});
