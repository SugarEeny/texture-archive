/**
 * 責務: ページ画像の読み込みに失敗したときのカード。理由をサーバから取り直して表示し、
 *       元のファイルをダウンロードする導線を出す（URL が無ければ出さない）。全ページ共通
 *       （psd 専用ではないので `psd/` の外に置く）
 * 利用元: ViewerPageImage（手順13-4予定。`<img onError>` から出す）
 * 依存: usePageLoadError（理由の取り直し） / useContentDownload（ダウンロード開始）/
 *       gestureCore の VIEWER_INTERACTIVE_ATTR（ジェスチャから除外する marker）
 * 注意: 操作部品はダウンロードボタンだけ（VIEWER_INTERACTIVE_ATTR + pointer-events-auto、
 *       click/dblclick は stopPropagation）。SP ではカードが画面を埋めるので、カード全体を
 *       操作部品にするとその上でスワイプできなくなる（実機で確認）。カードは素通しにする。
 *       理由の文はサーバの「この〜は表示できません（理由）」から見出しと重なる前置きを除く
 */
import { TriangleAlert, Download } from 'lucide-react';
import { Button } from '../ui/button';
import { usePageLoadError } from '../../hooks/viewer/usePageLoadError';
import { useContentDownload } from '../../hooks/useContentDownload';
import { VIEWER_INTERACTIVE_ATTR } from '../../hooks/viewer/gestureCore';
import { FLOATING_SURFACE, FLOATING_TEXT_STRONG, FLOATING_TEXT_MUTED } from './floatingMenuStyles';
import { DownloadIosActions } from '../download/DownloadIosActions';

const INTERACTIVE_PROPS = { [VIEWER_INTERACTIVE_ATTR]: '' };

/** 「この〜は表示できません（理由）」なら括弧の中だけを返す（見出しと同じことを繰り返さない） */
function toReasonText(message: string): string {
  const m = /^この.+?は表示できません（(.+)）$/.exec(message);
  return m ? m[1] : message;
}

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

interface Props {
  /** 読み込みに失敗した画像の URL。同じ URL を取り直して理由を求める */
  src: string;
  /** ダウンロード対象の URL。無ければボタンを出さない */
  downloadUrl: string | null;
}

export function ViewerPageError({ src, downloadUrl }: Props) {
  const { message } = usePageLoadError(src);
  const { isPreparing, error, start, pendingShare, share, copyUrl, copyLink, copyResult } =
    useContentDownload();

  return (
    <div
      className={`${FLOATING_SURFACE} rounded-xl shadow-overlay flex max-w-md flex-col items-center gap-2.5 px-8 py-6`}
    >
      <TriangleAlert size={32} strokeWidth={1.5} className='text-destructive' />
      <span className={`${FLOATING_TEXT_STRONG} text-base font-bold`}>
        この画像は表示できません
      </span>
      <span
        className={`${FLOATING_TEXT_MUTED} max-w-[22.5rem] text-center text-sm leading-relaxed`}
      >
        {message === null ? '確認中…' : toReasonText(message)}
      </span>
      {downloadUrl && (
        <>
          {/* 操作部品の印と伝播の停止は包みに置く。ボタンは事前確認中に disabled になり、
              disabled のボタンは React がハンドラを呼ばず pointer-events-none にもなるため、
              ボタン自身に置くとダブルクリックの 2 回目が親（Canvas の等倍切替）へ抜ける */}
          <span
            {...INTERACTIVE_PROPS}
            className='pointer-events-auto mt-1.5 inline-flex gap-2'
            onClick={stop}
            onDoubleClick={stop}
          >
            <Button
              variant='outline'
              className='gap-2'
              disabled={isPreparing}
              onClick={() => void start(downloadUrl)}
            >
              <Download className='size-4' />
              元のファイルをダウンロード
            </Button>
            <DownloadIosActions
              pendingShare={pendingShare}
              onShare={share}
              copyUrl={copyUrl}
              onCopyLink={copyLink}
              copyResult={copyResult}
            />
          </span>
          {error && (
            <span role='alert' className='text-xs text-destructive'>
              {error}
            </span>
          )}
        </>
      )}
    </div>
  );
}
