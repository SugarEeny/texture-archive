import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AudioArtworkBackdrop } from './AudioArtworkBackdrop';
import { artworkGradient } from '../../../utils/artworkPalette';

const RED = [{ h: 27, c: 0.2 }];

describe('AudioArtworkBackdrop', () => {
  it('palette が null なら何も出さない（ページの地 --background のまま）', () => {
    const { container } = render(<AudioArtworkBackdrop palette={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('操作を拾わない背面の面を画面いっぱいに敷く', () => {
    render(<AudioArtworkBackdrop palette={RED} />);
    const root = screen.getByTestId('audio-artwork-backdrop');
    expect(root).toHaveAttribute('aria-hidden', 'true');
    expect(root).toHaveClass('pointer-events-none', 'absolute', 'inset-0', '-z-10');
  });

  // テーマの切り替えで作り直さずに済むよう、全テーマ分を変数で渡して CSS で選ぶ
  it('ライト / ダークのグラデーションを変数で渡し、テーマで切り替える', () => {
    render(<AudioArtworkBackdrop palette={RED} />);
    const root = screen.getByTestId('audio-artwork-backdrop');
    expect(root.style.getPropertyValue('--art-grad-light')).toBe(artworkGradient(RED, 'light'));
    expect(root.style.getPropertyValue('--art-grad-dark')).toBe(artworkGradient(RED, 'dark'));
    expect(root).toHaveClass('bg-(image:--art-grad-light)', 'dark:bg-(image:--art-grad-dark)');
  });

  it('モノクロ配色では灰色の濃淡にする（§1.7 は chroma 0）', () => {
    render(<AudioArtworkBackdrop palette={RED} />);
    const root = screen.getByTestId('audio-artwork-backdrop');
    expect(root.style.getPropertyValue('--art-grad-mono-dark')).toBe(artworkGradient([], 'dark'));
    expect(root).toHaveClass('[.mono.dark_&]:bg-(image:--art-grad-mono-dark)');
  });

  it('色の取れないジャケット（[]）でも灰色の濃淡で敷く', () => {
    render(<AudioArtworkBackdrop palette={[]} />);
    expect(
      screen.getByTestId('audio-artwork-backdrop').style.getPropertyValue('--art-grad-dark')
    ).toBe(artworkGradient([], 'dark'));
  });
});
