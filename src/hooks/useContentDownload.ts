import { useCallback, useState } from 'react';
import { api } from '../services/api';
import { apiFetch } from '../services/apiFetch';
import { triggerUrlDownload } from '../utils/triggerUrlDownload';
import {
  DOWNLOAD_TOO_LARGE_MESSAGE,
  SHARE_UNAVAILABLE_MESSAGE,
  canUseShareSheet,
  copyTextFallback,
  isDownloadSizeExceeded,
  responseToShareFile,
  shareFile,
  toAbsoluteUrl
} from '../utils/iosShareDownload';

interface UseContentDownloadReturn {
  /** 事前チェック中。ボタンの disabled に使う */
  isPreparing: boolean;
  error: string | null;
  /** 開始できたら true。呼び出し側はこれを見てモーダルを閉じる */
  start: (url: string) => Promise<boolean>;
  /** 共有シートを開き直す必要がある（transient activation が切れて再操作待ち） */
  pendingShare: boolean;
  /** pendingShare の間、ユーザー操作から呼び直して共有シートを再度開く */
  share: () => void;
  /**
   * アプリから保存できないとき（HTTP で共有シートが無い / 上限超過）に Safari へ貼るためのリンク。
   * null なら出さない
   */
  copyUrl: string | null;
  /** copyUrl をクリップボードへ写す */
  copyLink: () => void;
  /** コピーの結果。failed なら URL を手で写せる欄を出す（iOS でコピーが効かないことがある） */
  copyResult: 'copied' | 'failed' | null;
}

const GENERIC_ERROR_MESSAGE = 'ダウンロードを開始できませんでした';

/**
 * 作品ファイルのダウンロードを開始する。
 *
 * 転送自体はブラウザの DL マネージャに任せる（作品は数 GB になり得るため）。
 * このフックの仕事は「開始してよいかを HEAD で確かめ、駄目ならページ内にエラーを出す」こと。
 * 直リンクのままだとエラー JSON がファイルとして落ちてしまい、成否が分からない。
 *
 * 進捗はブラウザ側に出るので、ここでは追跡しない。
 *
 * iOS のホーム画面アプリ（standalone）では、リンクで開くとファイルがアプリ内に表示されて
 * 戻れなくなり、別ビュー（window.open）で開いてもアプリ内ブラウザが白紙のまま
 * `Content-Disposition: attachment` を扱えない（いずれも実機で確認）。そのため standalone
 * だけは `navigator.share({ files })` の共有シート経由で保存する
 * （→ `src/utils/iosShareDownload.ts`）。共有シートは押した直後でないと開けないため、
 * 取得が長引いて期限切れ（`NotAllowedError`）になったら `pendingShare` を立て、
 * `share()` をユーザー操作から呼び直せるようにする。
 */
function isIosStandalone(): boolean {
  return (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function useContentDownload(): UseContentDownloadReturn {
  const [isPreparing, setIsPreparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [copyUrl, setCopyUrl] = useState<string | null>(null);
  const [copyResult, setCopyResult] = useState<'copied' | 'failed' | null>(null);

  const start = useCallback(async (url: string) => {
    setError(null);
    setPendingFile(null);
    setCopyUrl(null);
    setCopyResult(null);
    setIsPreparing(true);
    try {
      if (isIosStandalone()) {
        if (!canUseShareSheet()) {
          setCopyUrl(toAbsoluteUrl(url));
          throw new Error(SHARE_UNAVAILABLE_MESSAGE);
        }
        const preflight = await api.preflightDownload(url);
        if (isDownloadSizeExceeded(preflight.size)) {
          setCopyUrl(toAbsoluteUrl(url));
          throw new Error(DOWNLOAD_TOO_LARGE_MESSAGE);
        }
        const response = await apiFetch(url);
        if (!response.ok) throw new Error(GENERIC_ERROR_MESSAGE);
        const file = await responseToShareFile(response, url);
        const outcome = await shareFile(file);
        if (outcome === 'pending') {
          setPendingFile(file);
          return false;
        }
        return true;
      }
      await api.preflightDownload(url);
      triggerUrlDownload(url);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : GENERIC_ERROR_MESSAGE);
      return false;
    } finally {
      // finally に置くのが要点。失敗時に戻し忘れるとボタンが永久に disabled になる
      setIsPreparing(false);
    }
  }, []);

  const share = useCallback(() => {
    if (!pendingFile) return;
    setError(null);
    // ユーザー操作から呼ばれた直後（await をまたがない）でないと transient activation が
    // 保てず、共有シートが開けない。ここでは pendingFile への await を挟まずに
    // shareFile を呼ぶ
    void shareFile(pendingFile)
      .then((outcome) => {
        if (outcome !== 'pending') setPendingFile(null);
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : GENERIC_ERROR_MESSAGE);
      });
  }, [pendingFile]);

  const copyLink = useCallback(() => {
    if (copyUrl) setCopyResult(copyTextFallback(copyUrl) ? 'copied' : 'failed');
  }, [copyUrl]);

  return {
    isPreparing,
    error,
    start,
    pendingShare: pendingFile !== null,
    share,
    copyUrl,
    copyLink,
    copyResult
  };
}
