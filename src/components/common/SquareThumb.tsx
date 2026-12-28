import type { ReactNode } from 'react';
import { ContentTypePlaceholder } from './ContentTypePlaceholder';
import { cn } from '../../lib/utils';

interface Props {
  src?: string | null;
  alt: string;
  /** 画像が無い / 読めない時のプレースホルダー種別 */
  contentTypeId?: string;
  /** 画像が無い時、種別プレースホルダーの代わりに出すもの（小さい行のアイコンなど） */
  fallback?: ReactNode;
  /** プレースホルダーのアイコンサイズ(px)。枠の実寸に合わせて呼び出し側が決める */
  iconSize?: number;
  /** 選択中。枠を内側に描くので、余白ゼロで敷き詰めても隣に踏まれない */
  selected?: boolean;
  /** 箱の左上に重ねるもの（種別・年齢区分のチップ） */
  topLeft?: ReactNode;
  /** 箱の右上に重ねるもの（選択チェック・お気に入り★） */
  topRight?: ReactNode;
  /** 箱の下端いっぱいに敷くもの（進捗・シークバー） */
  bottom?: ReactNode;
  /** 箱そのものへの追加クラス（角丸を変えたい時など） */
  className?: string;
  onImgError?: () => void;
}

/**
 * 縦長・横長・正方形が混在するサムネイルの唯一の収め方（docs/design_system.md §7.5）。
 *
 * **正方形の箱に object-fit: contain で収める。**
 * アーカイブにはマンガ(縦長)・動画(横長)・音声のジャケット(正方形)・壁紙(超横長)が混在する。
 * cover で切ると絵の主役が消え、比率なりに置くと行の高さが揃わない。正方形 + contain なら
 * 絵は絶対に切れず、箱の寸法が中身に左右されない。
 *
 * **バッジと進捗は「絵」ではなく「箱」の縁に置く。** 絵の形が変わっても位置が動かないので、
 * グリッドの中で目が同じ場所を追える。そのためのスロットが topLeft / topRight / bottom。
 *
 * 作法自体は ViewerVariantModal が先に採っていたもの（aspect-square + object-contain）で、
 * これはその抽出。作品一覧カードのサムネだけは例外で、ユーザー設定 `--ta-thumb-fit` に従うため
 * ここは通さない（あちらは「敷き詰めて眺める」用途で cover/contain を選べる仕様がある）。
 */
export function SquareThumb({
  src,
  alt,
  contentTypeId,
  fallback,
  iconSize = 40,
  selected,
  topLeft,
  topRight,
  bottom,
  className,
  onImgError
}: Props) {
  return (
    <div
      data-testid='square-thumb'
      className={cn(
        'relative aspect-square w-full overflow-hidden rounded-lg border border-border bg-muted',
        // 選択枠は内側に描く。外側 ring だと余白ゼロのグリッドで隣接タイルに踏まれて辺が消える
        selected && 'border-primary outline-2 -outline-offset-2 outline-primary',
        className
      )}
    >
      {src ? (
        <img
          src={src}
          alt={alt}
          onError={onImgError}
          className='h-full w-full object-contain'
          loading='lazy'
        />
      ) : fallback ? (
        <div className='flex h-full w-full items-center justify-center text-muted-foreground'>
          {fallback}
        </div>
      ) : (
        <ContentTypePlaceholder contentTypeId={contentTypeId} iconSize={iconSize} />
      )}

      {topLeft && <div className='absolute top-1.5 left-1.5 flex gap-1'>{topLeft}</div>}
      {topRight && <div className='absolute top-1.5 right-1.5 flex gap-1'>{topRight}</div>}
      {bottom && <div className='absolute right-0 bottom-0 left-0'>{bottom}</div>}
    </div>
  );
}
