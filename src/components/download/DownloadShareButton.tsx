import { Share } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface Props {
  /** 準備済みのファイルで共有シートを開き直す（useContentDownload の share） */
  onShare: () => void;
  className?: string;
}

/**
 * iOS のホーム画面アプリ（standalone）限定の「保存する」ボタン。
 *
 * useContentDownload の `pendingShare` が true の間だけ呼び出し側が表示する。
 * 共有シートは transient activation（ユーザー操作の直後）でないと開けないため、
 * 本体取得に時間がかかって期限が切れた場合はエラーにせずこのボタンで再操作を待つ。
 */
export function DownloadShareButton({ onShare, className }: Props) {
  return (
    <Button variant='default' className={`gap-2 ${className ?? ''}`} onClick={onShare}>
      <Share className='size-4' />
      保存する
    </Button>
  );
}
