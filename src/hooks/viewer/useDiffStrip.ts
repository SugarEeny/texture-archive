/**
 * 責務: フィルムストリップ（差分グループの帯）の開閉・現在ページの所属・グループ内の前後
 *       送り（`[` / `]`）を扱う
 * 利用元: ViewerBottomArea
 * 依存: findDiffGroupOf / indexInGroup / neighborInGroup（utils/diffGroups）/
 *       useNavigate（react-router-dom）/ buildViewerUrl / isDialogKeyEvent
 * 注意: `open` は「帯を出したい」という利用者の意思、`visible = open && group != null`。
 *       所属の無いページへページ送りしても `open` は落とさない（戻れば再び見える）。
 *       `[` / `]` は `visible` の間だけ `document` の keydown を購読し、`useEffectEvent` で
 *       最新の `group`/`jump` を参照しつつ購読 effect 自体は `visible` だけに依存させる
 *       （`useDocumentKeyboard.ts` と同じ形）。入力欄フォーカス中・IME 中・ダイアログ表示中は無視。端は
 *       `neighborInGroup` のクランプに任せる（循環しない）。
 *       `jump` は同じ contentId なら `onGoto`（同一ビューアー内移動）、別 contentId なら
 *       `navigate(buildViewerUrl(...), {replace:true})` で直接遷移する。
 *       `useVariantSwitchNavigation` は使わない —
 *       あちらはモーダルクローズ後の popstate を合図に navigate する設計で、帯はモーダル
 *       ではないため popstate が発火しない（同フックの JSDoc の「モーダルを開いていない
 *       経路ではこのフックを使わず直接 navigate する」を参照）。
 *       ブラウザ戻るボタンでは閉じない（履歴を積まないバーの一部として扱う）。
 */
import { useState, useCallback, useEffect, useEffectEvent, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  findDiffGroupOf,
  indexInGroup,
  neighborInGroup,
  type DiffGroupLike
} from '../../utils/diffGroups';
import { buildViewerUrl } from '../../utils/viewerUrl';
import { isImeKeyEvent } from '../../utils/imeGuard';
import { isDialogKeyEvent } from '../../utils/dialogKeyGuard';
import type { DiffGroupPageRef } from '../../types/diffGroups';

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable;
}

interface UseDiffStripInput {
  contentId: number;
  currentPage: number;
  groups: DiffGroupLike[];
  loaded: boolean;
  /** 同じ作品内の移動（orch.handleGoto） */
  onGoto: (page: number) => void;
}

export function useDiffStrip({
  contentId,
  currentPage,
  groups,
  loaded,
  onGoto
}: UseDiffStripInput) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  const group = useMemo(
    () => (loaded ? findDiffGroupOf(groups, contentId, currentPage) : null),
    [loaded, groups, contentId, currentPage]
  );

  const visible = open && group != null;
  const index = group ? indexInGroup(group, contentId, currentPage) + 1 : 0;
  const count = group?.pages.length ?? 0;

  const toggle = useCallback(() => {
    // 所属の無いページでは開かない（チップ自体を出さない呼び出し側の前提を、フック側でも守る）
    if (!group) return;
    setOpen((prev) => !prev);
  }, [group]);

  const close = useCallback(() => setOpen(false), []);

  const jump = useCallback(
    (ref: DiffGroupPageRef) => {
      if (ref.contentId === contentId) {
        onGoto(ref.page);
      } else {
        navigate(buildViewerUrl(ref.contentId, { page: ref.page }), { replace: true });
      }
    },
    [contentId, onGoto, navigate]
  );

  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (isImeKeyEvent(e) || isTypingTarget(e.target) || isDialogKeyEvent(e)) return;
    if (e.key !== '[' && e.key !== ']') return;
    if (!group) return;
    const next = neighborInGroup(group, contentId, currentPage, e.key === ']' ? 1 : -1);
    if (next) jump(next);
  });

  useEffect(() => {
    if (!visible) return;
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [visible]);

  return { group, index, count, open, visible, toggle, close, jump };
}
