import { Download } from 'lucide-react';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import { useContentDownload } from '../../hooks/useContentDownload';
import { DownloadIosActions } from '../download/DownloadIosActions';

interface Props {
  url: string;
  /** 読み上げ用の説明。「〜をダウンロード」の〜にあたる部分 */
  name: string;
  className?: string;
}

/**
 * ファイル一覧の行に置く小さなダウンロードボタン。
 *
 * 対象が1つに決まっている行から使うのでモーダルは挟まず、押したらすぐ落とす。
 * 失敗はページ内に出す場所が無いので、アイコンを destructive にしてツールチップと
 * スクリーンリーダー向けテキストで理由を伝える。
 */
export function FileDownloadButton({ url, name, className }: Props) {
  const { isPreparing, error, start, pendingShare, share, copyUrl, copyLink, copyResult } =
    useContentDownload();

  return (
    <>
      <button
        type='button'
        aria-label={`${name}をダウンロード`}
        title={error ?? undefined}
        disabled={isPreparing}
        onClick={() => start(url)}
        className={`p-1 rounded-sm hover:bg-accent shrink-0 disabled:opacity-50 ${className ?? ''}`}
      >
        {isPreparing ? (
          <BrandSpinner size={14} className='text-muted-foreground' />
        ) : (
          <Download
            className={`size-3.5 ${error ? 'text-destructive' : 'text-muted-foreground'}`}
          />
        )}
      </button>
      <DownloadIosActions
        pendingShare={pendingShare}
        onShare={share}
        copyUrl={copyUrl}
        onCopyLink={copyLink}
        copyResult={copyResult}
        className='ml-1'
      />
      {error && (
        <span role='alert' className='sr-only'>
          {error}
        </span>
      )}
    </>
  );
}
