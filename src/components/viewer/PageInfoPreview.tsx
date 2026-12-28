import { api } from '../../services/api';
import { useViewerPageSource } from '../../contexts/ViewerPageSourceContext';
import { resolvePageLabel } from '../../hooks/viewer/usePageMetas';
import type { PageQuality } from '../../types/pageQuality';
import type { PageName } from '../../hooks/viewer/usePageMetas';

interface Props {
  contentId: number;
  page: number;
  pageQuality: PageQuality;
  pageNames: Map<number, PageName>;
}

export function PageInfoPreview({ contentId, page, pageQuality, pageNames }: Props) {
  const name = pageNames.get(page);
  const label = name ? resolvePageLabel(name.entry, name.container) : null;

  // 未表示の psd ページは統合画像を取得しない（プレースホルダーのまま）。
  // サムネイル（thumb）は表示状態に関係なく出してよい対象なので、そちらへ落とす
  const view = useViewerPageSource(contentId).viewFor(page, pageQuality);
  const src =
    view.kind === 'psd-placeholder' ? api.getContentPageUrl(contentId, page, 'thumb') : view.src;

  return (
    <div className='flex flex-col items-center gap-2 p-4 md:h-full'>
      {/* SP: h-[40vh] 固定高でレターボックス / PC: flex-1 で親高に追従 */}
      <div className='relative w-full h-[40vh] md:h-auto md:flex-1 md:min-h-0 bg-muted flex items-center justify-center overflow-hidden'>
        <img src={src} alt={`ページ ${page}`} className='max-w-full max-h-full object-contain' />
      </div>
      {label && (
        <p className='text-xs text-muted-foreground truncate w-full text-center px-1' title={label}>
          {label}
        </p>
      )}
    </div>
  );
}
