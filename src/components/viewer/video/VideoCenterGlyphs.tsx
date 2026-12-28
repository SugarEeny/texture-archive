// 単色塗りつぶし(白70%)・角丸なし・境界に黒シャドウのグリフ。lucide は縁取り/角丸が出るため自前 SVG。
const BASE = 'fill-current text-on-art-fg/70 drop-shadow-[0_0_4px_rgba(0,0,0,0.85)]';
const CENTER_GLYPH = `size-24 ${BASE}`;
const SIDE_GLYPH = `size-12 ${BASE}`;

export function PlayGlyph() {
  return (
    <svg viewBox='0 0 24 24' className={CENTER_GLYPH} aria-hidden='true'>
      <polygon points='6 4 20 12 6 20' />
    </svg>
  );
}

export function PauseGlyph() {
  return (
    <svg viewBox='0 0 24 24' className={CENTER_GLYPH} aria-hidden='true'>
      <rect x='6' y='4' width='4' height='16' />
      <rect x='14' y='4' width='4' height='16' />
    </svg>
  );
}

// ⏮ 頭出し/前へ: 縦バー + 左向き三角
export function SkipStartGlyph() {
  return (
    <svg viewBox='0 0 24 24' className={SIDE_GLYPH} aria-hidden='true'>
      <rect x='5' y='5' width='3' height='14' />
      <polygon points='20 5 20 19 10 12' />
    </svg>
  );
}

// ⏭ 末尾/次へ: 右向き三角 + 縦バー
export function SkipEndGlyph() {
  return (
    <svg viewBox='0 0 24 24' className={SIDE_GLYPH} aria-hidden='true'>
      <polygon points='4 5 4 19 14 12' />
      <rect x='16' y='5' width='3' height='14' />
    </svg>
  );
}
