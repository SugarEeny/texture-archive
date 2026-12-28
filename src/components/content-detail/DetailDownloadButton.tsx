import { useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '../ui/button';
import { ContentDetail } from '../../types/ui';
import { DownloadModal } from '../download/DownloadModal';

interface Props {
  content: ContentDetail;
  /** モーダルを開いた時に展開しておく対象（詳細ページで選択中のバリアント） */
  initialTargetId?: number;
  /** レールのアイコン行に置く形。文字を出さない */
  iconOnly?: boolean;
  /** アップロード中・finalize 中（サーバーがダウンロードを 409 で止める間） */
  disabled?: boolean;
}

/**
 * 詳細ヒーローのダウンロードボタン。
 *
 * `DetailListActions` と同型で、DetailHero を膨らませないために切り出している
 * （DetailHero は行数の目安 150 を既に超えている）。
 */
export function DetailDownloadButton({ content, initialTargetId, iconOnly, disabled }: Props) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        size={iconOnly ? 'icon' : 'lg'}
        variant='outline'
        className={iconOnly ? undefined : 'gap-2'}
        aria-label={iconOnly ? 'ダウンロード' : undefined}
        title={iconOnly ? 'ダウンロード' : undefined}
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        <Download className='size-4' />
        {!iconOnly && 'ダウンロード'}
      </Button>
      {open && (
        <DownloadModal
          open={open}
          onOpenChange={setOpen}
          content={content}
          initialTargetId={initialTargetId}
        />
      )}
    </>
  );
}
