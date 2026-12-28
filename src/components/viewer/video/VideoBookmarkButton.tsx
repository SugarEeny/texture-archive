import { BookmarkPlus } from 'lucide-react';
import { FloatingMenuButton } from '../FloatingMenuButton';

interface Props {
  hasAnnotation: boolean;
  onClick: () => void;
}

/** 動画ビューアーのブックマーク追加ボタン（情報モーダルを開く）。通常/compact 共用。 */
export function VideoBookmarkButton({ hasAnnotation, onClick }: Props) {
  return (
    <FloatingMenuButton
      icon={<BookmarkPlus className='size-5' />}
      label='ブックマークを追加'
      title='ブックマークを追加（評価・タグ）'
      iconOnly
      onClick={onClick}
      className={hasAnnotation ? 'text-primary hover:text-primary' : undefined}
    />
  );
}
