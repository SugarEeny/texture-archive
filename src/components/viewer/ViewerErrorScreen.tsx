import { X } from 'lucide-react';
import { Button } from '../ui/button';
import { useViewerClose } from '../../hooks/viewer/useViewerClose';

interface Props {
  message: string;
  /** 戻り先のコンテンツ ID。取得失敗などで不明なときは省略（コンテンツ一覧へフォールバック） */
  contentId?: number;
}

/**
 * ビューアーが開けなかったときの全画面エラー表示。
 * ビューアー本体（上部バーの閉じるボタンを持つ階層）より外側で描画されるため、
 * ここでしか離脱できない。閉じる導線を必ず添える。
 */
export function ViewerErrorScreen({ message, contentId }: Props) {
  const close = useViewerClose(contentId === undefined ? '/contents' : `/contents/${contentId}`);

  return (
    <div className='flex h-[var(--app-height)] flex-col items-center justify-center gap-6 bg-black px-6 text-center text-on-art-fg'>
      <p data-testid='viewer-error-message'>{message}</p>
      {/* 面はテーマに依らず常に黒のため、テーマ追従トークンではなく固定色の --on-art-* を使う（§1.5） */}
      <Button
        variant='ghost'
        onClick={close}
        className='border border-on-art-fg/20 text-on-art-fg hover:bg-on-art-fg/10 hover:text-on-art-fg'
      >
        <X className='size-4' />
        閉じる
      </Button>
    </div>
  );
}
