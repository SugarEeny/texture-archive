import { api } from '../../services/api';
import { ViewerThumbImage } from './ViewerThumbImage';
import { resolvePageLabel } from '../../hooks/viewer/usePageMetas';
import type { PageName } from '../../hooks/viewer/usePageMetas';

interface Props {
  contentId: number;
  page: number;
  pageNames: Map<number, PageName>;
  naturalSizes: Map<number, { width: number; height: number }>;
}

/** ページ属性モーダルの見出し行。96px の正方形サムネ + ページ番号 + ファイル名 / 原寸（B-2 案） */
export function PageAttributePreviewHeader({ contentId, page, pageNames, naturalSizes }: Props) {
  const name = pageNames.get(page);
  const fileName = name ? resolvePageLabel(name.entry, name.container) : null;
  const size = naturalSizes.get(page);
  const label = fileName && size ? `${fileName} · ${size.width} × ${size.height}` : fileName;

  return (
    <div className='flex items-center gap-4'>
      <div className='size-24 shrink-0 rounded-xl bg-muted overflow-hidden'>
        <ViewerThumbImage
          src={api.getContentPageUrl(contentId, page, 'thumb')}
          alt={`ページ ${page}`}
          className='w-full h-full'
          imgClassName='w-full h-full object-contain'
        />
      </div>
      <div className='flex flex-col gap-1 min-w-0'>
        <span className='text-base font-semibold'>ページ {page}</span>
        {label && <span className='text-xs text-muted-foreground truncate'>{label}</span>}
      </div>
    </div>
  );
}
