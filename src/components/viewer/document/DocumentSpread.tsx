import type { CSSProperties, ReactNode } from 'react';

interface DocumentSpreadProps {
  writingMode: 'horizontal' | 'vertical';
  /** フロー1枚分の幅（px）。2ページ目が無いときの空きページ幅に使う */
  flowWidth: number;
  /** ノド幅（px）＝ 向かい合うページの余白 2×pageMargin（最小幅あり） */
  gutter: number;
  /** ノドに区切り線を引くか */
  divider: boolean;
  /** 現在ページ（横書きなら左・縦書きなら右） */
  primary: ReactNode;
  /** 次ページ。文書末尾では null（空きページになる） */
  secondary: ReactNode | null;
}

/**
 * 見開き（2ページ並置）のレイアウト。ページの中身には関与せず、渡された2枚を左右に並べてノドを空ける。
 *
 * multicol の column は inline 軸にしか積まれないため、縦書き(vertical-rl)では column が上下に積まれる。
 * つまり1つのフローから左右2ページを切り出すことは原理的にできず、**同じ内容のフローを2枚描いて
 * それぞれ別のページを切り抜く**しかない（横書きも経路を1本に保つため同じ方式にしている）。
 *
 * DOM 順は [primary, secondary] 固定で、物理配置は flex-direction で決める
 * （DocumentPageTrack のスロット左右反転と同じ規約）:
 * - 横書き(LTR): 現在ページ=左 / 次ページ=右
 * - 縦書き(RTL): 現在ページ=右 / 次ページ=左
 *
 * 注意:
 * - **2ページ目が無くても幅を保つ**（空きページを置く）。縮めると最終見開きだけページ位置が動く。
 * - 区切り線は `bg-current` でテーマ文字色を継承する。文章ビューアーは独自の背景色
 *   （light/dark/sepia）を持つため、`bg-border` 等のアプリ theme トークンでは浮く。
 *   位置は左右ページが同幅ゆえコンテナ中央＝ノド中央（flex-direction に依存しない）。
 */
export function DocumentSpread({
  writingMode,
  flowWidth,
  gutter,
  divider,
  primary,
  secondary
}: DocumentSpreadProps) {
  const style: CSSProperties = {
    gap: gutter,
    flexDirection: writingMode === 'vertical' ? 'row-reverse' : 'row'
  };

  return (
    <div data-document-spread className='relative flex' style={style}>
      {primary}
      {secondary ?? <div data-spread-blank aria-hidden style={{ width: flowWidth }} />}
      {divider && (
        <div
          data-spread-divider
          aria-hidden='true'
          className='pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-current opacity-[0.12]'
        />
      )}
    </div>
  );
}
