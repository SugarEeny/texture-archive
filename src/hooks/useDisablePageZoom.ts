/**
 * 責務: ビューア等の全画面 UI mount 中だけブラウザのページピンチズームを抑止する
 * 利用元: ContentsReadPage (ViewerBody)
 * 依存: index.html の viewport meta タグ
 * 注意:
 *   - unmount 時に元の content を必ず復元すること
 *   - クライアント専用ページから呼ぶため document 直接アクセスで OK
 *   - 書換後も viewport-fit=cover を維持すること（これを落とすと iOS が safe-area インセットを適用し全画面化が崩れる）
 */
import { useEffect } from 'react';

export function useDisablePageZoom(): void {
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    if (!meta) return;
    const original = meta.getAttribute('content') ?? '';
    meta.setAttribute(
      'content',
      'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover'
    );
    return () => meta.setAttribute('content', original);
  }, []);
}
