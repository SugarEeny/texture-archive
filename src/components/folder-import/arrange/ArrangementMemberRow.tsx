import { Input } from '@/components/ui/input';
import { useLoaded } from '@/hooks/folderImport/useLoaded';
import { cn } from '@/lib/utils';
import { api } from '@/services/api';
import type { FolderImportWorkMemberDto } from '@/types/folderImport';
import { formatSize } from '@/utils/fileUtils';
import type { ArrangementRole, ArrangementRow } from '@/utils/folderImport/arrangementDraft';
import { fileRangeLabel, sheetCountLabel } from '@/utils/folderImport/workView';
import { MemberSamples } from '../detail/MemberSamples';

const ROLE_OPTIONS: readonly { value: ArrangementRole; label: string }[] = [
  { value: 'main', label: '本体' },
  { value: 'page', label: '続き' },
  { value: 'variant', label: 'バリアント' },
  { value: 'excluded', label: '取り込まない' }
];

interface Props {
  member: FolderImportWorkMemberDto;
  row: ArrangementRow;
  /** 場所の短い名前 */
  place: string;
  /** 「作者A のファイルと中身が同じです」 */
  sameAs: string | null;
  canBePage: boolean;
  revision: number;
  disabled: boolean;
  onRole: (id: number, role: ArrangementRole) => void;
  onLabel: (id: number, label: string) => void;
}

/** ID でまとめた件は sourcePath がフォルダなので、末尾に / を付けてファイルと見分ける */
function pathLabel({ sourcePath, name }: FolderImportWorkMemberDto): string {
  const path = sourcePath.normalize('NFC');
  return path.split('/').at(-1) === name ? path : `${path}/`;
}

/** 元の場所 1 つ。見本・ファイル名を見て、役割を選ぶ */
export function ArrangementMemberRow({
  member,
  row,
  place,
  sameAs,
  canBePage,
  revision,
  disabled,
  onRole,
  onLabel
}: Props) {
  const { data, isLoading } = useLoaded(`item:${member.id}:${revision}`, () =>
    api.getFolderImportItem(member.id)
  );
  const names = data?.files.map((file) => file.name) ?? [];
  const isMain = row.role === 'main';
  const hint = isMain ? 'ほかの行で「本体」を選ぶと入れ替わります' : sameAs;

  return (
    <li className='flex items-center gap-4 border-t border-border py-3 max-lg:flex-wrap max-lg:gap-x-3 max-lg:gap-y-2'>
      <MemberSamples
        itemId={member.id}
        detail={data}
        isLoading={isLoading}
        // 狭い幅では先頭の 1 枚だけにして、ファイル名の幅を残す
        className='w-62 shrink-0 max-lg:w-14 max-lg:[&>*:not(:first-child)]:hidden'
      />
      <div className='min-w-0 flex-1 max-lg:basis-0'>
        <p title={member.sourcePath} className='truncate text-sm font-semibold'>
          {pathLabel(member)}
        </p>
        <p className='truncate text-xs font-medium text-muted-foreground'>
          {fileRangeLabel(names, member.fileCount)}
        </p>
        <p className='truncate text-[11px] font-medium tabular-nums text-muted-foreground'>
          {sheetCountLabel([member])} ・ {formatSize(member.totalBytes)}
        </p>
      </div>
      <div
        role='radiogroup'
        aria-label={`${place}の役割`}
        className='flex shrink-0 gap-1 max-lg:w-full'
      >
        {ROLE_OPTIONS.map(({ value, label }) => {
          const isActive = value === row.role;
          const isBlocked = isMain ? !isActive : value === 'page' && !canBePage;
          return (
            <button
              key={value}
              type='button'
              role='radio'
              aria-checked={isActive}
              disabled={disabled || isBlocked}
              onClick={() => onRole(member.id, value)}
              className={cn(
                'h-9 rounded-lg border border-border px-2 text-xs font-semibold whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-45 max-lg:h-10',
                isActive ? 'bg-primary-soft text-primary' : 'hover:bg-accent'
              )}
            >
              {label}
            </button>
          );
        })}
      </div>
      <div className='w-38 shrink-0 max-lg:w-full'>
        {row.role === 'variant' ? (
          <Input
            value={row.label}
            onChange={(e) => onLabel(member.id, e.target.value)}
            disabled={disabled}
            maxLength={100}
            aria-label={`${place}のバリアントの名前`}
            className='max-lg:h-10'
          />
        ) : (
          hint !== null && <p className='text-[11px] font-medium text-muted-foreground'>{hint}</p>
        )}
      </div>
    </li>
  );
}
