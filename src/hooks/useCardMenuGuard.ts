import { useCallback, useRef } from 'react';

/**
 * 責務: カードのコンテキストメニュー（Radix ContextMenu）の開閉を追跡し、
 *       スマホの長押しでメニューが開いた直後に発火する click（pointerup 由来）を
 *       抑止すべきか判定する。長押し→メニュー表示→指を離した瞬間の click が
 *       カードの navigate を誘発して詳細画面へ遷移してしまうのを防ぐ。
 * 利用元: src/components/contents/ContentCard.tsx
 * 依存: なし（時刻のみ）
 * 注意: ContextMenu.onOpenChange に onOpenChange を、各 onClick の先頭で
 *       isSuppressed() を呼ぶこと。デスクトップの右クリックには影響しない。
 */

// メニューが閉じてから click を無視する猶予（長押し由来の click を吸収）
const SUPPRESS_AFTER_CLOSE_MS = 400;

export function useCardMenuGuard() {
  const openRef = useRef(false);
  const lastOpenAtRef = useRef(0);

  const onOpenChange = useCallback((open: boolean) => {
    openRef.current = open;
    if (open) lastOpenAtRef.current = Date.now();
  }, []);

  const isSuppressed = useCallback(
    () => openRef.current || Date.now() - lastOpenAtRef.current < SUPPRESS_AFTER_CLOSE_MS,
    []
  );

  return { onOpenChange, isSuppressed };
}
