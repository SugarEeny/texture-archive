import { Content } from '../../types/ui';
import { ProcessingOverlay } from './ProcessingOverlay';
import { ContentTypePlaceholder } from '../common/ContentTypePlaceholder';
import { useProcessingStatus } from '../../hooks/useProcessingStatus';
import { getContentTypeGradientClass } from '../../utils/contentTypeVisual';
import { cn } from '../../lib/utils';

interface Props {
  product: Content;
  imgError: boolean;
  onImgError: () => void;
  /** サイズ指定（通常リスト size-28 / コンパクト size-8 / タイル w-full aspect-square）。呼び出し側が渡す */
  className: string;
  /** プレースホルダーアイコンのサイズ。既定 20（行・コンパクト向け）。タイルはサムネが大きいため呼び出し側で拡大する */
  iconSize?: number;
  /** プレースホルダー表示時のみアイコン下に出す補助テキスト（ContentTypePlaceholder の caption）。
   * サムネ画像がある間は無視される（img には出さない）。タイルのタイトル非表示時、サムネ無しタイルが
   * 種別アイコンだけになって見分けがつかなくなるのを避けるために ContentTile が渡す */
  caption?: string;
}

/**
 * リスト / コンパクト行 / タイルの静止サムネ。CardThumbnail と違い、カルーセル・ドラッグシーク・
 * トラックリストは持たない（行の密度に対して操作面が小さすぎるためカード専用に残す）。
 * 領域は呼び出し側が className で確保し、画像の収め方（cover / contain）は表示設定の CSS 変数
 * `--ta-thumb-fit` に従う（`.ta-thumb-fit`。既定は cover）。変数が無い文脈では cover にフォールバックする。
 * contain 時の余白は種別グラデーション（プレースホルダーと同じ配色）が下地になる。
 * バッジは持たない（通常リストでは情報エリア側、タイルはサムネ上に呼び出し側が重ねる。ContentRow.tsx / ContentTile.tsx 参照）。
 * 進捗バーは行の密度では意味を持たないため出さない。
 */
export function RowThumbnail({
  product,
  imgError,
  onImgError,
  className,
  iconSize = 20,
  caption
}: Props) {
  const processingInfo = useProcessingStatus(product.id);
  const showPlaceholder = !product.thumbnailUrl || imgError;

  return (
    <div
      data-testid='row-thumbnail'
      className={cn('relative shrink-0 overflow-hidden rounded-sm bg-muted', className)}
    >
      {showPlaceholder ? (
        <ContentTypePlaceholder
          contentTypeId={product.type}
          iconSize={iconSize}
          caption={caption}
        />
      ) : (
        <img
          src={product.thumbnailUrl ?? ''}
          alt={product.title}
          draggable={false}
          className={cn('h-full w-full ta-thumb-fit', getContentTypeGradientClass(product.type))}
          onError={onImgError}
        />
      )}
      {processingInfo && <ProcessingOverlay info={processingInfo} />}
    </div>
  );
}
