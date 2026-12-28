/**
 * 責務: 作品一覧の表示設定を購読し、`.ta-content-grid` へ渡す CSS 変数をグリッドルートへ直接書き込む
 * 利用元: ContentList（callback ref として渡す）
 * 依存: contentsViewStore（購読のみ、React state は持たない）/ contentsView の純粋関数 / ResizeObserver
 * 注意: 列数・余白・角丸・fit は DOM 構造に影響しない「見た目だけの値」のため、React state を経由すると
 *       変更のたびに ContentList / VirtuosoGrid のツリー全体が再レンダーされてしまう。callback ref +
 *       `el.style.setProperty()` の直接書き込みにすることで、表示設定を変えても React 側は一切
 *       再レンダーしない（react-performance.md の rerender-use-ref-transient-values。前例:
 *       useDocumentSwipe.attachTrackInner）。DOM 構造が変わる値（viewMode・タイトル/バッジ表示）は
 *       別途 useContentsViewValue（primitive セレクタ）で購読し、そちらは通常どおり再レンダーする。
 *       列数モードではティア判定を CSS に任せるため計測しない（resize 監視ゼロ）。幅モードのときだけ
 *       グリッド要素を observe し、ResizeObserver の張り直しは表示形式・幅設定・gap が変わった
 *       ときだけに絞る（サイドバー開閉の `transition-[margin-left]` 中に無駄な作り直しをしないため）。
 *       算出した列数が変わらないときも再書き込みしない。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ContentsViewSettings } from '../types/contentsView';
import { subscribeContentsView, getContentsView } from '../utils/contentsViewStore';
import {
  resolveColumnCount,
  resolveViewVars,
  resolveTier,
  resolveSizeConfig,
  resolveEffectiveGapPx,
  type ContentsViewVars,
  type ContentsViewTier
} from '../utils/contentsView';

/** 計測値がどの幅設定で求められたかを添えて持つ。設定変更直後の古い列数を使わないための照合キー */
interface Measurement {
  key: string;
  columns: number;
}

function applyVars(el: HTMLElement, vars: ContentsViewVars): void {
  for (const [name, value] of Object.entries(vars)) {
    el.style.setProperty(name, value);
  }
}

/** ストアの設定を読み、forcedViewMode があれば viewMode だけ差し替える */
function readConfig(forcedViewMode?: ContentsViewSettings['viewMode']): ContentsViewSettings {
  const config = getContentsView();
  return forcedViewMode ? { ...config, viewMode: forcedViewMode } : config;
}

/**
 * グリッドルートへ CSS 変数を直接書き込む callback ref を返す。
 * 列数・余白・角丸・fit を変えても ContentList は再レンダーしない。
 * forcedViewMode を渡すと、ストアの viewMode の代わりにその値で列数・gap を決める
 * （詳細ページ等、/contents の表示形式と独立に表示形式を指定する呼び出し側用。
 * 角丸・fit・余白などその他の値はユーザー設定のまま）。値は呼び出し側のマウント中に変えない前提
 */
export function useContentsViewVars(
  forcedViewMode?: ContentsViewSettings['viewMode']
): (el: HTMLElement | null) => void {
  const elRef = useRef<HTMLElement | null>(null);
  const unsubscribeRef = useRef<(() => void) | null>(null);
  const resizeObserverRef = useRef<ResizeObserver | null>(null);
  const measuredRef = useRef<Measurement | null>(null);
  // 幅モードで現在 observe 中のキー。表示形式・幅設定・gap が変わらない限り張り直さない
  const observedKeyRef = useRef<string | null>(null);

  const apply = useCallback(() => {
    const el = elRef.current;
    if (!el) return;
    const config = readConfig(forcedViewMode);
    const { mode, width } = resolveSizeConfig(config);
    const gap = resolveEffectiveGapPx(config);
    // viewMode / gap も含める: 表示形式や余白を変えた直後に別モードの古い列数を使い続けないため
    const key = `${config.viewMode}:${width.basis}:${width.px}:${gap}`;
    const columns =
      mode === 'width' && measuredRef.current?.key === key ? measuredRef.current.columns : null;
    applyVars(el, resolveViewVars(config, columns));

    if (mode !== 'width') {
      resizeObserverRef.current?.disconnect();
      resizeObserverRef.current = null;
      observedKeyRef.current = null;
      return;
    }
    if (observedKeyRef.current === key) return;
    resizeObserverRef.current?.disconnect();
    observedKeyRef.current = key;
    const observer = new ResizeObserver(([entry]) => {
      const measuredColumns = resolveColumnCount(
        entry.contentRect.width,
        width.basis,
        width.px,
        gap
      );
      if (measuredRef.current?.key === key && measuredRef.current.columns === measuredColumns) {
        return;
      }
      measuredRef.current = { key, columns: measuredColumns };
      const target = elRef.current;
      if (target) applyVars(target, resolveViewVars(readConfig(forcedViewMode), measuredColumns));
    });
    observer.observe(el);
    resizeObserverRef.current = observer;
  }, [forcedViewMode]);

  return useCallback(
    (el: HTMLElement | null) => {
      unsubscribeRef.current?.();
      unsubscribeRef.current = null;
      resizeObserverRef.current?.disconnect();
      resizeObserverRef.current = null;
      observedKeyRef.current = null;
      measuredRef.current = null;
      elRef.current = el;
      if (!el) return;
      apply();
      unsubscribeRef.current = subscribeContentsView(apply);
    },
    [apply]
  );
}

/**
 * いま見ている画面が属するティアを返す（ドロワーの編集対象に使う）。
 * グリッドの描画自体は CSS のメディアクエリが担当するため、ここでの再レンダーはグリッドに影響しない。
 */
export function useCurrentContentsViewTier(): ContentsViewTier {
  const [tier, setTier] = useState<ContentsViewTier>(() => resolveTier(window.innerWidth));
  useEffect(() => {
    const onResize = () => setTier(resolveTier(window.innerWidth));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return tier;
}
