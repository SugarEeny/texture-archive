import { useState } from 'react';
import { useProcessingStatus } from './useProcessingStatus';

/**
 * 自分のアップロードが「作品を止める」状態から抜けたら進む合図（作品詳細の読み直し用）。
 *
 * 詳細は id が変わらないと取り直さないので、処理中に開いた画面は完了しても止まったままになる。
 * 抜けた瞬間（完了でジョブが消える・失敗する）を前回の値と比べて拾う（docs/patterns.md
 * 「prop が変わった時に state を作り直す」。effect で setState しない）。
 * ほかの端末のアップロードは手元のキューに無いので拾えない（案内文で再読み込みを促す）。
 */
export function useUploadDoneReloadKey(contentId: number | undefined): number {
  const blocking = useProcessingStatus(contentId)?.blocksAccess ?? false;
  const [seenBlocking, setSeenBlocking] = useState(blocking);
  const [key, setKey] = useState(0);
  if (seenBlocking !== blocking) {
    setSeenBlocking(blocking);
    if (!blocking) setKey((k) => k + 1);
  }
  return key;
}
