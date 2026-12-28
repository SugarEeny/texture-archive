import { memo, useMemo, type CSSProperties } from 'react';
import { artworkGradient, type ArtworkHue } from '../../../utils/artworkPalette';

interface AudioArtworkBackdropProps {
  /** useArtworkPalette の結果。null なら敷かない / [] なら灰色の濃淡 */
  palette: ArtworkHue[] | null;
}

/**
 * 音声ビューアー全体の背景（design_system §1.6.1）。ジャケットから取った色相で 135° の
 * 3 色グラデーションを敷く。明るさはテーマごとに固定なので幕は要らない。
 * ライト / ダーク / モノクロの 4 通りを CSS 変数で渡し、テーマの切り替えに CSS だけで追従する
 * （モノクロは chroma 0 の配色なので灰色の濃淡にする。§1.7）。
 * 親（fixed z-50）が重なり順の基準になるので、-z-10 で親の地の上・中身の下に描かれる。
 */
export const AudioArtworkBackdrop = memo(function AudioArtworkBackdrop({
  palette
}: AudioArtworkBackdropProps) {
  const style = useMemo(
    () =>
      palette
        ? ({
            '--art-grad-light': artworkGradient(palette, 'light'),
            '--art-grad-dark': artworkGradient(palette, 'dark'),
            '--art-grad-mono-light': artworkGradient([], 'light'),
            '--art-grad-mono-dark': artworkGradient([], 'dark')
          } as CSSProperties)
        : undefined,
    [palette]
  );
  if (!style) return null;
  return (
    <div
      aria-hidden
      data-testid='audio-artwork-backdrop'
      style={style}
      className='pointer-events-none absolute inset-0 -z-10 bg-(image:--art-grad-light) dark:bg-(image:--art-grad-dark) [.mono_&]:bg-(image:--art-grad-mono-light) [.mono.dark_&]:bg-(image:--art-grad-mono-dark)'
    />
  );
});
