/**
 * 責務: 波形の canvas に渡す色（--muted / --muted-foreground / --primary）を CSS 変数から読む。
 * 利用元: WaveformMinimap / WaveformDetail
 * 依存: <html> の class（ライト/ダークの `.dark`・配色の `.mono`）の変化を MutationObserver で監視する
 *       （next-themes と useColorPalette はどちらも <html> の class を書くので、ここで両方拾える）
 * 注意: canvas は CSS 変数を解決できないので computed style を文字列にして渡す必要がある。
 */
import { useEffect, useState } from 'react';
import type { WaveformColors } from '../../utils/waveformDraw';

const FALLBACK: WaveformColors = {
  background: '#eeeeee',
  wave: '#777777',
  accent: '#555555'
};

/** probe 要素へ CSS 変数を当て、computed の色（oklch でも rgb でも canvas が読める形）を得る */
function readColor(probe: HTMLElement, varName: string, fallback: string): string {
  probe.style.color = `var(${varName})`;
  const value = getComputedStyle(probe).color;
  return value || fallback;
}

export function readWaveformColors(root: HTMLElement = document.documentElement): WaveformColors {
  const probe = document.createElement('span');
  probe.style.display = 'none';
  root.appendChild(probe);
  try {
    return {
      background: readColor(probe, '--muted', FALLBACK.background),
      wave: readColor(probe, '--muted-foreground', FALLBACK.wave),
      accent: readColor(probe, '--primary', FALLBACK.accent)
    };
  } finally {
    probe.remove();
  }
}

export function useWaveformColors(): WaveformColors {
  const [colors, setColors] = useState<WaveformColors>(() => readWaveformColors());

  useEffect(() => {
    const reread = () => {
      const next = readWaveformColors();
      setColors((prev) =>
        prev.background === next.background &&
        prev.wave === next.wave &&
        prev.accent === next.accent
          ? prev
          : next
      );
    };
    reread();
    const mo = new MutationObserver(reread);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
  }, []);

  return colors;
}
