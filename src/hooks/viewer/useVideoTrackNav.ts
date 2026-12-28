/**
 * 責務: 中央トランスポートの「頭出し/前へ」「末尾/次へ」操作を組み立てる。
 *       複数ファイル動画はファイル切替、単体動画は先頭/末尾シークに振り分ける。
 * 利用元: useVideoViewerOrchestrator → VideoCenterTransport（goToFile）
 * 依存: VideoController.seek / 親から渡る searchParams・setSearchParams（?file 書換）
 * 注意: 先頭付近(≤HEAD_THRESHOLD_S)で頭出しを押すと前のファイルへ移動する。
 *       ファイル切替時は ?restart=1 を付与し ?t を削除して移動先を先頭から再生する。
 *       純粋に保つため searchParams 系はフック内で購読せず引数で受け取る。
 */

/** 「先頭で押した」とみなす秒数。これ以下なら頭出しではなく前ファイルへ移動 */
const HEAD_THRESHOLD_S = 3;

export interface VideoTrackNav {
  onPrev: () => void;
  onNext: () => void;
  prevLabel: string;
  nextLabel: string;
  nextDisabled: boolean;
}

interface Params {
  fileCount: number;
  fileIndex: number;
  currentTime: number;
  duration: number;
  seek: (t: number) => void;
  searchParams: URLSearchParams;
  setSearchParams: (params: URLSearchParams, opts?: { replace?: boolean }) => void;
}

export function useVideoTrackNav({
  fileCount,
  fileIndex,
  currentTime,
  duration,
  seek,
  searchParams,
  setSearchParams
}: Params): VideoTrackNav {
  const multi = fileCount > 1;

  const switchFile = (index: number) => {
    const next = new URLSearchParams(searchParams);
    next.set('file', String(index));
    next.set('restart', '1');
    next.delete('t');
    setSearchParams(next, { replace: true });
  };

  const onPrev = () => {
    if (multi && currentTime <= HEAD_THRESHOLD_S && fileIndex > 0) switchFile(fileIndex - 1);
    else seek(0);
  };

  const onNext = () => {
    if (multi) {
      if (fileIndex < fileCount - 1) switchFile(fileIndex + 1);
    } else seek(duration);
  };

  return {
    onPrev,
    onNext,
    prevLabel: multi ? '前へ' : '頭出し',
    nextLabel: multi ? '次へ' : '末尾へ',
    nextDisabled: multi && fileIndex >= fileCount - 1
  };
}
