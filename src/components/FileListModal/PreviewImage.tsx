import { Image as ImageIcon, FileText } from 'lucide-react';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import { ViewerThumbImage } from '../viewer/ViewerThumbImage';

interface PreviewImageProps {
  previewUrl?: string;
  isImage: boolean;
  isExtracting?: boolean;
  imgTestId?: string;
}

/**
 * FileListModal プレビュー領域の画像部分。
 * - URL あり: ViewerThumbImage（読み込み中スピナー + エラーアイコン付き）
 * - URL なし & 展開中: BrandSpinner（zip 展開待ち）
 * - URL なし & 画像: ImageIcon（プレビュー未生成）
 * - それ以外: FileText アイコン
 */
export function PreviewImage({ previewUrl, isImage, isExtracting, imgTestId }: PreviewImageProps) {
  if (previewUrl) {
    return (
      <ViewerThumbImage
        src={previewUrl}
        alt=''
        imgTestId={imgTestId}
        className='w-full h-full flex items-center justify-center'
        imgClassName='max-w-full max-h-full object-contain'
        spinnerClassName='text-muted-foreground'
      />
    );
  }
  if (isExtracting) {
    return (
      <BrandSpinner size={32} data-testid='preview-loading' className='text-muted-foreground' />
    );
  }
  if (isImage) {
    return <ImageIcon className='w-10 h-10 text-muted-foreground opacity-40' />;
  }
  return <FileText className='w-10 h-10 text-muted-foreground opacity-40' />;
}
