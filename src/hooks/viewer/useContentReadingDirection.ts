/**
 * 責務: 作品そのものの綴じ方向（Content.readingDirection）の表示と保存（楽観的更新）
 * 利用元: ViewerBodyModals（ViewerSettingsDialog の ContentDirectionField へ渡す）
 * 依存: api.updateContent / types/ui の ContentDetail（Pick で id と readingDirection のみ）
 * 注意: 保存してもこの作品を開いている間の表示方向は変えない（次に開いた時から優先ポリシーに
 *       従って効く。`useDirectionOnOpen` は作品ごとに一度しか決めないため）。
 *       作品 id が変わったら（バリアント / 読了後の遷移）その作品の値へ切り替える。
 *       `usePageAttributes.ts` と同じく「作品 id と組で持ち、導出で切り替える」形にし、
 *       effect 内の同期 setState を避けている（前の作品の楽観値を新しい作品に混ぜない）。
 */
import { useState, useCallback } from 'react';
import { api } from '../../services/api';
import type { ContentDetail } from '../../types/ui';

export type ContentDirectionValue = 'rtl' | 'ltr' | null;

export function useContentReadingDirection(
  content: Pick<ContentDetail, 'id' | 'readingDirection'>
) {
  const [override, setOverride] = useState<{ id: number; value: ContentDirectionValue } | null>(
    null
  );

  const value: ContentDirectionValue =
    override?.id === content.id ? override.value : (content.readingDirection ?? null);

  const save = useCallback(
    async (next: ContentDirectionValue): Promise<void> => {
      const contentId = content.id;
      const previous =
        override?.id === contentId ? override.value : (content.readingDirection ?? null);
      setOverride({ id: contentId, value: next });
      try {
        await api.updateContent(contentId, { readingDirection: next });
      } catch {
        // 1 値だけなので、失敗したら素直に元の値へ戻す（再試行できればよい。ログは不要）
        setOverride({ id: contentId, value: previous });
      }
    },
    [content.id, content.readingDirection, override]
  );

  return { value, save };
}
