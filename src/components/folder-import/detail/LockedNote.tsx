import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import type { FolderImportItemDto } from '@/types/folderImport';

/** もう決定を変えられない件の説明と、できた作品へのリンク */
export function LockedNote({ item, reason }: { item: FolderImportItemDto; reason: string }) {
  const contentId = item.contentId ?? item.target?.contentId ?? null;
  return (
    <div className='flex flex-col items-start gap-2'>
      <p className='text-sm'>{reason}</p>
      {contentId !== null && (
        <Button asChild variant='outline' size='sm'>
          <Link to={`/contents/${contentId}`}>作品を開く</Link>
        </Button>
      )}
    </div>
  );
}
