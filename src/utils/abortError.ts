/**
 * AbortSignal 由来の中断か。
 * DOMException は jsdom などで `instanceof Error` が false になるので、name で判定する。
 */
export function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name: unknown }).name === 'AbortError'
  );
}
