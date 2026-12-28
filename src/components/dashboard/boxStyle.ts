import type { CSSProperties } from 'react';
import { cn } from '@/lib/utils';
import type { BoxBorder, BoxOverflow, BoxRadius, BoxStyle, BoxSurface } from '@/types/dashboard';

/**
 * グループ / ウィジェット共通の見た目（BoxStyle）を、className と inline style に解決する。
 *
 * 責務の分け方:
 * - **静的に決まるもの（サーフェスのプリセット / 角丸 / はみ出し）は Tailwind クラス**。
 *   テーマトークン経由でライト・ダーク両対応になるため。
 * - **ユーザーが数値・任意色で指定するもの（枠線の幅と色 / 背景の任意色 / 回転）は inline style**。
 *   Tailwind の任意値クラス（`border-[3px]` 等）を文字列連結で組み立てると JIT がソースを
 *   走査しても見つけられずクラスが生成されないため、動的な値は必ず style 側へ載せる。
 */
export interface ResolvedBoxStyle {
  className: string;
  style: CSSProperties;
}

/**
 * サーフェスのプリセット（`.claude/rules/frontend-conventions.md`「サーフェストークンの使い分け」）。
 * none = 透明（キャンバスの地をそのまま見せる）/ card = ページ地から浮かせる箱 /
 * muted = 凹み面 / accent = 弱い強調。
 *
 * accent に `bg-accent` を当てないのは、規約が `bg-accent` を「行・リストアイテムのホバーや選択」
 * 専用とし面の塗りに使わないと定めているため。強調の塗りは `bg-primary/10` を使う。
 */
const SURFACE_CLASS: Record<BoxSurface, string> = {
  none: '',
  card: 'bg-card',
  muted: 'bg-muted',
  accent: 'bg-primary/10'
};

/**
 * 角丸。**md が `rounded-xl` なのは、このプロジェクトの基準角丸が `--radius-xl`(10px) だから**。
 * `--radius` を shadcn 標準式に戻した際に `rounded-md` は 4px まで縮んでおり、
 * `src/index.css` は `[data-slot][class~='rounded-md']` で shadcn 側だけを 10px へ引き上げている。
 * WidgetFrame は data-slot を持たない素の div なのでその救済に乗らず、直接 `rounded-xl` を指定する。
 */
const RADIUS_CLASS: Record<BoxRadius, string> = {
  none: 'rounded-none',
  sm: 'rounded-sm',
  md: 'rounded-xl',
  lg: 'rounded-2xl',
  full: 'rounded-full'
};

const OVERFLOW_CLASS: Record<BoxOverflow, string> = {
  clip: 'overflow-hidden',
  scroll: 'overflow-auto'
};

/** 枠線の太さ。custom は「辺を選ぶ」ためのモードなので thin と同じ 1px を使う */
const BORDER_WIDTH_PX: Record<Exclude<BoxBorder, 'none'>, number> = {
  thin: 1,
  thick: 2,
  custom: 1
};

const ALL_SIDES = { top: true, right: true, bottom: true, left: true } as const;

/** `#rrggbb` + 不透明度を `rgb(r g b / a)` へ畳み込む。alpha を別プロパティに逃がさず 1 値で持つため */
function hexToRgbWithAlpha(hex: string, alpha: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  const r = (value >> 16) & 0xff;
  const g = (value >> 8) & 0xff;
  const b = value & 0xff;
  return `rgb(${r} ${g} ${b} / ${alpha})`;
}

/**
 * 背景。任意色 `bg` があればプリセットのクラスは出さずに backgroundColor へ入れる。
 * **bgOpacity は任意色にだけ適用する** — プリセットはトークン側で階調が決まっており、
 * そこへ更に透過を掛けると設計された明度差（card > background > muted > accent）が崩れるため。
 */
function resolveBackground(box: BoxStyle): { surfaceClass: string; style: CSSProperties } {
  if (!box.bg) return { surfaceClass: SURFACE_CLASS[box.surface], style: {} };
  return { surfaceClass: '', style: { backgroundColor: hexToRgbWithAlpha(box.bg, box.bgOpacity) } };
}

/**
 * 枠線。色は borderColor 指定が無ければ `var(--border)` に落とす。
 * `border-primary` は使わない — アクセントは「選択中」と「押せる」を表す色なので
 * （docs/design_system.md）。
 */
function resolveBorder(box: BoxStyle): CSSProperties {
  if (box.border === 'none') return {};
  const width = BORDER_WIDTH_PX[box.border];
  // 辺の選択が効くのは custom のときだけ。thin / thick は borderSides を見ない
  const sides = box.border === 'custom' ? box.borderSides : ALL_SIDES;
  const px = (enabled: boolean) => `${enabled ? width : 0}px`;
  return {
    borderStyle: 'solid',
    borderColor: box.borderColor ?? 'var(--border)',
    borderTopWidth: px(sides.top),
    borderRightWidth: px(sides.right),
    borderBottomWidth: px(sides.bottom),
    borderLeftWidth: px(sides.left)
  };
}

export function resolveBoxStyle(box: BoxStyle): ResolvedBoxStyle {
  const background = resolveBackground(box);
  return {
    className: cn(background.surfaceClass, RADIUS_CLASS[box.radius], OVERFLOW_CLASS[box.overflow]),
    style: {
      ...background.style,
      ...resolveBorder(box),
      // 0 度でも transform を出すと合成レイヤーが増えるだけなので、傾けたときだけ載せる
      ...(box.rotate !== 0 ? { transform: `rotate(${box.rotate}deg)` } : {})
    }
  };
}
