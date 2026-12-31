import { useEffect, useRef } from 'react';

/**
 * `value`（下見の件数など）が変わるたびに、返した ref の要素を見える位置までスクロールする。
 *
 * 「件数を見てから実行する」画面で、ボタンを下に残す（`ModalScrollLayout`）と、件数が画面の外に出たまま
 * 実行できてしまう。`value` は結果のオブジェクトをそのまま渡す（同じ件数でも、確認し直したら動かす）。
 */
export function useRevealOnChange<T extends HTMLElement>(value: unknown) {
  const ref = useRef<T>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'nearest' });
  }, [value]);
  return ref;
}
