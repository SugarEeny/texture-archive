/**
 * 責務: ViewerCanvas の「表示中グループ」の確定（デバウンス→画像の先読み→表示切替）を持つ。
 *       未表示の psd ページ（プレースホルダー）は統合画像を持たないため、待たずに即確定する
 * 利用元: ViewerCanvas
 * 依存: useViewerPageSource（psd プレースホルダーかどうかの判定）
 * 注意:
 *   - Context（pageSource）は effect の依存に入れず、`useEffectEvent` で読む
 *     （`loadOrSkip` は毎レンダー最新の pageSource を見るが、effect 自体の再実行は招かない）
 *   - group/quality が変わっても、実際に画像が揃うまで表示は前のグループのまま
 *     （displayedGroup/displayedQuality）。ViewerCanvas 側はこれを描画に使う
 */
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useViewerPageSource } from '../../contexts/ViewerPageSourceContext';
import type { PageGroup } from './pageGrouping';
import type { PageQuality } from '../../types/pageQuality';

const DEBOUNCE_MS = 200;
const SPINNER_DELAY_MS = 150;

function loadImage(url: string): Promise<void> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve();
    img.onerror = () => resolve();
    img.src = url;
  });
}

export function useCanvasPageCommit(
  contentId: number,
  group: PageGroup,
  quality: PageQuality | undefined,
  onReady: (() => void) | undefined
): { displayedGroup: PageGroup; displayedQuality: PageQuality | undefined; isLoading: boolean } {
  const pageSource = useViewerPageSource(contentId);
  const [displayedGroup, setDisplayedGroup] = useState(group);
  const [displayedQuality, setDisplayedQuality] = useState(quality);
  const [isLoading, setIsLoading] = useState(false);
  const lastCommitRef = useRef(0);
  const hasCommittedRef = useRef(false);

  const rawGroupKey = group.kind === 'pair' ? `${group.right}-${group.left}` : String(group.page);
  const groupKey = `${rawGroupKey}|${quality}`;
  const rawDisplayedKey =
    displayedGroup.kind === 'pair'
      ? `${displayedGroup.right}-${displayedGroup.left}`
      : String(displayedGroup.page);
  const displayedKey = `${rawDisplayedKey}|${displayedQuality}`;

  // 未表示の psd ページは待たずに即確定する（プレースホルダーには統合画像が無いので取得しない）
  const loadOrSkip = useEffectEvent((page: number, q: PageQuality | undefined): Promise<void> => {
    const view = pageSource.viewFor(page, q);
    return view.kind === 'psd-placeholder' ? Promise.resolve() : loadImage(view.src);
  });

  useEffect(() => {
    if (groupKey === displayedKey && hasCommittedRef.current) return;
    let cancelled = false;

    const spinnerTimer = window.setTimeout(() => {
      if (!cancelled) setIsLoading(true);
    }, SPINNER_DELAY_MS);

    const elapsed = Date.now() - lastCommitRef.current;
    const delay = Math.max(0, DEBOUNCE_MS - elapsed);

    const debounceTimer = window.setTimeout(async () => {
      const pages = group.kind === 'pair' ? [group.right, group.left] : [group.page];
      await Promise.all(pages.map((p) => loadOrSkip(p, quality)));
      if (cancelled) return;
      clearTimeout(spinnerTimer);
      setDisplayedGroup(group);
      setDisplayedQuality(quality);
      lastCommitRef.current = Date.now();
      setIsLoading(false);
      if (!hasCommittedRef.current) {
        hasCommittedRef.current = true;
        onReady?.();
      }
    }, delay);

    return () => {
      cancelled = true;
      clearTimeout(spinnerTimer);
      clearTimeout(debounceTimer);
    };
    // loadOrSkip は useEffectEvent（常に最新を読む安定した関数）のため依存に入れない
  }, [groupKey, displayedKey, group, quality, onReady]);

  return { displayedGroup, displayedQuality, isLoading };
}
