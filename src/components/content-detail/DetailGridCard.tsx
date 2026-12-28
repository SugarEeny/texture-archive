import { useState, type ReactNode } from 'react';
import { SquareThumb } from '../common/SquareThumb';
import { cn } from '../../lib/utils';

interface Props {
  src?: string | null;
  alt: string;
  contentTypeId?: string;
  /** キャプション1行目。12/16・500（label） */
  title: string;
  /** キャプション2行目。11/14・500・muted（micro）。null なら1行だけ */
  subtitle?: string | null;
  selected?: boolean;
  /** 箱の左上（巻数・ページ番号のチップ） */
  topLeft?: ReactNode;
  /** 箱の右上（選択チェック） */
  topRight?: ReactNode;
  /** 箱の下端（進捗・シークバー） */
  bottom?: ReactNode;
  onClick?: () => void;
  /** 読み上げ用。省略時は title をそのまま使う */
  ariaLabel?: string;
  /**
   * カードの下の行（タグ・操作ボタン）。**カードの button の外**に置く（button の入れ子を作らない）。
   * 押すとカードが選ばれる範囲に含まれない
   */
  footer?: ReactNode;
}

/**
 * 情報タブ以外のタブが共通で使うグリッドの1枚（リファレンス DetailB の `sq-cap`）。
 *
 * しおり・バリアント・シリーズは中身こそ違うが、**「正方形のサムネ + 左上のチップ +
 * 下端の進捗 + 2行のキャプション」という形は同じ**。3か所で別々に組むと、
 * チップの位置やキャプションの行数が少しずつずれて、同じ画面の中で揃わなくなる。
 *
 * 箱そのものの作法（正方形 + contain・バッジは箱の縁）は `SquareThumb` が持つ
 * （docs/design_system.md §7.5）。ここが足すのはキャプションと押せることだけ。
 *
 * **キャプションは必ず truncate する。** 折り返すとカードごとに高さが変わり、
 * グリッドの行が揃わなくなる。
 *
 * **画像が取れなかったらプレースホルダへ落とす。** しおりのサムネはページやフレームを
 * その場で切り出す URL なので、実体が無い作品では 404 になる。素の `<img>` のままだと
 * 壊れたアイコンと alt テキストがチップに重なって出る。
 */
export function DetailGridCard({
  src,
  alt,
  contentTypeId,
  title,
  subtitle,
  selected,
  topLeft,
  topRight,
  bottom,
  onClick,
  ariaLabel,
  footer
}: Props) {
  const [failed, setFailed] = useState(false);

  const body = (
    <>
      <SquareThumb
        src={failed ? null : src}
        onImgError={() => setFailed(true)}
        alt={alt}
        contentTypeId={contentTypeId}
        iconSize={32}
        selected={selected}
        topLeft={topLeft}
        topRight={topRight}
        bottom={bottom}
      />
      <div className='min-w-0'>
        <p
          className={cn(
            'truncate text-xs font-medium',
            selected ? 'text-primary' : 'text-foreground'
          )}
          title={title}
        >
          {title}
        </p>
        {subtitle && (
          <p className='truncate text-[11px] font-medium text-muted-foreground'>{subtitle}</p>
        )}
      </div>
    </>
  );

  if (!onClick) {
    return (
      <div className='flex min-w-0 flex-col gap-1.5'>
        {body}
        {footer}
      </div>
    );
  }

  const button = (
    <button
      type='button'
      onClick={onClick}
      aria-label={ariaLabel ?? title}
      className='group flex min-w-0 flex-col gap-1.5 text-left'
    >
      {body}
    </button>
  );
  if (!footer) return button;
  return (
    <div className='flex min-w-0 flex-col gap-1.5'>
      {button}
      {footer}
    </div>
  );
}

/**
 * カードを並べる枠。**列数は置かれた箱の幅で決める**（`@container`）。
 * 詳細ページのタブは、広い画面では右カラム・狭い画面では全幅に置かれるので、
 * ビューポートで決めると同じ幅なのに列数が変わる。
 */
export function DetailCardGrid({ children }: { children: ReactNode }) {
  return (
    <div className='@container'>
      <div className='grid grid-cols-2 gap-3 @md:grid-cols-3 @2xl:grid-cols-4 @4xl:grid-cols-5'>
        {children}
      </div>
    </div>
  );
}
