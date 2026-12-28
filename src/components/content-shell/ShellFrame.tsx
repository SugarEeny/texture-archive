import type { ComponentProps, ReactNode, Ref } from 'react';

interface Props extends Omit<ComponentProps<'div'>, 'children' | 'ref'> {
  /** 左右の列の上に 1 本、全幅で出すタブ行 */
  tabRow: ReactNode;
  left: ReactNode;
  right: ReactNode;
  /** 既存シェルの setContainerEl（コンテナ幅の計測）用 */
  containerRef?: Ref<HTMLDivElement>;
  /** 狭い幅（SP）。タブ行は余白も角も持たない全幅の 1 本になる（行自身が下に枠線を持つ） */
  narrow?: boolean;
}

/**
 * 追加 / 編集画面の 2 列の枠。タブ行は列の外（上）。
 * 右列の余白は FormPanel（mx-2 my-5）が持つので、左列は pb-5 にして、上はタブ行との間隔（pb-3）に任せる。
 * 左列は幅 288px（768px 以上のコンテナで 384px）で、700px 以下では隠す（代わりにタブ行の「ファイル」から開くシート）。
 */
export function ShellFrame({
  tabRow,
  left,
  right,
  containerRef,
  narrow,
  className,
  ...rest
}: Props) {
  return (
    <div
      ref={containerRef}
      className={`@container/shell mx-auto flex w-full max-w-6xl flex-1 flex-col overflow-hidden ${className ?? ''}`}
      {...rest}
    >
      <div className={narrow ? 'shrink-0' : 'shrink-0 px-3 pb-3 pt-5'}>{tabRow}</div>
      <div className='flex min-h-0 flex-1 overflow-hidden'>
        <div className='flex w-72 shrink-0 flex-col overflow-hidden pb-5 @[768px]:w-96 @max-[700px]:hidden'>
          {left}
        </div>
        <div className='flex min-w-0 flex-1 overflow-hidden'>{right}</div>
      </div>
    </div>
  );
}
