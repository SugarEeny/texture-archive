import { useLoaded } from '@/hooks/folderImport/useLoaded';
import { api } from '@/services/api';
import type { FolderImportWorkMemberDto } from '@/types/folderImport';
import { WarningNote } from '../WarningNote';
import { MemberSamples } from './MemberSamples';

interface Props {
  member: FolderImportWorkMemberDto;
  /** 「本体」「バリアント「整理済み」」 */
  label: string;
  /** 場所と枚数 */
  detail: string;
  revision: number;
}

/** 1 作品の構成のうちの 1 つ。役割・場所・見本の画像 */
export function WorkMemberSection({ member, label, detail, revision }: Props) {
  const { data, error, isLoading } = useLoaded(`item:${member.id}:${revision}`, () =>
    api.getFolderImportItem(member.id)
  );
  return (
    <section aria-label={label} className='flex flex-col gap-1 border-t border-border pt-2'>
      <div className='flex items-center gap-2'>
        <span className='h-5.5 max-w-3/5 shrink-0 truncate rounded-full bg-muted px-2 text-[11px] leading-5.5 font-medium text-muted-foreground'>
          {label}
        </span>
        <span
          title={member.sourcePath}
          className='min-w-0 flex-1 truncate text-xs font-medium text-muted-foreground'
        >
          {detail}
        </span>
      </div>
      <MemberSamples itemId={member.id} detail={data} isLoading={isLoading} />
      {data !== null && !data.unchanged && (
        <WarningNote>
          スキャンの後にファイルが変わっています。スキャンし直してから取り込んでください
        </WarningNote>
      )}
      {(error ?? member.errorMessage) !== null && (
        <p className='text-xs font-medium text-destructive'>{error ?? member.errorMessage}</p>
      )}
    </section>
  );
}
