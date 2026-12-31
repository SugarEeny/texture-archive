import { folderImportSampleUrl } from '@/services/api/folderImportApi';
import type { FolderImportItemDetailDto } from '@/types/folderImport';
import { cn } from '@/lib/utils';
import { SampleThumb } from './SampleThumb';

interface Props {
  itemId: number;
  /** まだ読めていなければ null。その間も高さを保ち、下の欄を動かさない */
  detail: FolderImportItemDetailDto | null;
  isLoading: boolean;
  className?: string;
}

/** 1 つの場所の見本の画像（最大 4 枚） */
export function MemberSamples({ itemId, detail, isLoading, className }: Props) {
  return (
    <div className={cn('flex min-h-14 gap-2', className)}>
      {isLoading && <SampleThumb src={null} alt='読み込み中' className='size-14' />}
      {Array.from({ length: detail?.sampleCount ?? 0 }, (_, index) => (
        <SampleThumb
          key={index}
          src={folderImportSampleUrl(itemId, index)}
          alt={detail?.files[index]?.name ?? `${index + 1} 枚目`}
          className='size-14'
        />
      ))}
    </div>
  );
}
