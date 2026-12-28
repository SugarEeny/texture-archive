/**
 * 責務: 本文面のテキスト選択を購読し、グローバル文字オフセット範囲 {start,end} に変換する。
 *       範囲しおり作成（選択→しおりに追加）の入力となる。
 * 利用元: useDocumentViewerOrchestrator
 * 依存: domOffsets.globalOffsetOf（DOM→オフセット、rt/rp 除外）
 * 注意: selectionchange を購読し、collapse・コンテナ外・解決不能な選択は null にする。
 *       clear() は選択自体もクリアする。containerRef は安定参照を渡すこと。
 *       onSelectStart は「選択なし → あり」に変わった時だけ呼ぶ（選択を広げる間は呼ばない）。
 *       フロートメニューを閉じ、選択メニューがパネルの裏に隠れないようにするための合図。
 */
import { useCallback, useEffect, useEffectEvent, useState, type RefObject } from 'react';
import { globalOffsetOf } from '../../../utils/document/domOffsets';

export interface DocumentSelectionRange {
  start: number;
  end: number;
}

export function useDocumentSelection(
  containerRef: RefObject<HTMLElement | null>,
  onSelectStart?: () => void
) {
  const [selection, setSelection] = useState<DocumentSelectionRange | null>(null);
  const notifySelectStart = useEffectEvent(() => onSelectStart?.());

  useEffect(() => {
    // 直前の selectionchange で選択があったか。「なし → あり」の切り替わりだけを拾う
    let active = false;
    const update = (next: DocumentSelectionRange | null) => {
      if (next && !active) notifySelectStart();
      active = next !== null;
      setSelection(next);
    };
    const onChange = () => {
      const container = containerRef.current;
      const sel = window.getSelection();
      if (!container || !sel || sel.rangeCount === 0 || sel.isCollapsed) {
        update(null);
        return;
      }
      const range = sel.getRangeAt(0);
      if (!container.contains(range.startContainer) || !container.contains(range.endContainer)) {
        update(null);
        return;
      }
      const a = globalOffsetOf(container, range.startContainer, range.startOffset);
      const b = globalOffsetOf(container, range.endContainer, range.endOffset);
      if (a === null || b === null) {
        update(null);
        return;
      }
      update({ start: Math.min(a, b), end: Math.max(a, b) });
    };
    document.addEventListener('selectionchange', onChange);
    return () => document.removeEventListener('selectionchange', onChange);
  }, [containerRef]);

  const clear = useCallback(() => {
    window.getSelection()?.removeAllRanges();
    setSelection(null);
  }, []);

  return { selection, clear };
}
