import { useEffect, useState } from 'react';

/**
 * 値の変化を delayMs だけ遅らせて返す。初回は待たずに初期値をそのまま返すため、
 * マウント直後の処理（初回フェッチ等）が遅延しない。
 *
 * delayMs 以内に何度値が変わっても、最後の値だけが一度反映される。
 */
export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
