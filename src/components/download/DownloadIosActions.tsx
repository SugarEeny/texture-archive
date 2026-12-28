import { Check, Link } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DownloadShareButton } from './DownloadShareButton';

interface Props {
  /** 共有シートの期限が切れて押し直し待ち（useContentDownload の pendingShare） */
  pendingShare: boolean;
  onShare: () => void;
  /** アプリから保存できないときに Safari へ貼るリンク（useContentDownload の copyUrl） */
  copyUrl: string | null;
  onCopyLink: () => void;
  copyResult: 'copied' | 'failed' | null;
  className?: string;
}

/**
 * iOS のホーム画面アプリ（standalone）でダウンロードを完了させるための追加の操作。
 * 共有シートの押し直し（「保存する」）と、アプリから保存できないとき
 * （HTTP で共有シートが無い / 上限超過）の「リンクをコピー」を出し分ける。
 * どちらも無ければ何も出さない。ダウンロードを呼ぶ 3 か所
 * （ダウンロードのモーダル・詳細のファイル行・表示できないページのカード）が共通で使う
 */
export function DownloadIosActions({
  pendingShare,
  onShare,
  copyUrl,
  onCopyLink,
  copyResult,
  className
}: Props) {
  if (!pendingShare && !copyUrl) return null;
  return (
    <>
      {pendingShare && <DownloadShareButton onShare={onShare} className={className} />}
      {copyUrl && (
        <Button variant='outline' className={`gap-2 ${className ?? ''}`} onClick={onCopyLink}>
          {copyResult === 'copied' ? <Check className='size-4' /> : <Link className='size-4' />}
          {copyResult === 'copied' ? 'コピーしました' : 'リンクをコピー'}
        </Button>
      )}
      {copyUrl && copyResult === 'failed' && (
        <div className='flex w-full flex-col gap-1'>
          <input
            readOnly
            aria-label='ダウンロードのリンク'
            value={copyUrl}
            onFocus={(e) => e.currentTarget.select()}
            className='w-full rounded-lg border border-input bg-background px-2 py-1.5 text-base'
          />
          <span className='text-xs text-muted-foreground'>
            コピーできませんでした。長押ししてコピーし、Safari に貼り付けてください
          </span>
        </div>
      )}
    </>
  );
}
