import { X } from 'lucide-react';
import { SquareThumb } from '@/components/common/SquareThumb';
import { Button } from '@/components/ui/button';
import { UnifiedModal } from '@/components/UnifiedModal';
import type { useArrangementDialog } from '@/hooks/folderImport/useArrangementDialog';
import type { FolderImportItemDto } from '@/types/folderImport';
import { arrangementResult, canBePageOf } from '@/utils/folderImport/arrangementDraft';
import { importItemDestination } from '@/utils/folderImport/importItemView';
import { confirmWorkLabel, sameAsText, workNote, workPlaces } from '@/utils/folderImport/workView';
import { KeyHint } from '../detail/KeyHint';
import { TargetSearch } from '../detail/TargetSearch';
import { Eyebrow } from '../Eyebrow';
import { ImportItemBadge } from '../ImportItemBadge';
import { WarningNote } from '../WarningNote';
import { ArrangementMemberRow } from './ArrangementMemberRow';

interface Props {
  item: FolderImportItemDto;
  arrangement: ReturnType<typeof useArrangementDialog>;
  /** 「ID が一致 1 / 18,204」 */
  position: string;
  revision: number;
  busy: boolean;
}

/** 開いた直後の Enter を確定にするため、最初の部品ではなくダイアログそのものにフォーカスを置く */
function focusDialogItself(e: Event) {
  e.preventDefault();
  if (e.currentTarget instanceof HTMLElement) e.currentTarget.focus();
}

/** 1 作品の構成を直す（承認済みの案 B）。場所ごとに、本体・続き・バリアント・取り込まない を選ぶ */
export function ArrangementDialog({ item, arrangement, position, revision, busy }: Props) {
  const { rows, target, problem, isChanged, close } = arrangement;
  const { work } = item;
  const places = workPlaces(work);
  const shown = importItemDestination(target === null ? item : { ...item, target });
  const externalId = target?.externalId ?? item.externalId ?? item.target?.externalId ?? null;
  const note = workNote(item);
  const subtitle = [shown.detail, externalId === null ? null : `ID ${externalId}`]
    .filter((part) => part !== null)
    .join(' ・ ');

  return (
    <UnifiedModal
      open
      onOpenChange={(open) => !open && close()}
      closeOnBackdropClick={false}
      onOpenAutoFocus={focusDialogItself}
      className='flex max-h-full w-270 max-w-full flex-col overflow-hidden outline-none max-lg:h-full'
    >
      <div className='flex items-center gap-3 px-6 pt-5 pb-3 max-lg:px-4 max-lg:pt-4'>
        <SquareThumb
          src={shown.thumbnailUrl}
          alt=''
          className='size-14 shrink-0 rounded-sm'
          iconSize={24}
        />
        <div className='min-w-0 flex-1'>
          <Eyebrow>構成を直す</Eyebrow>
          <h2 className='truncate text-base font-semibold'>{shown.title}</h2>
          <p className='truncate text-xs font-medium text-muted-foreground'>{subtitle}</p>
        </div>
        <span className='text-xs font-medium tabular-nums text-muted-foreground max-lg:hidden'>
          {position}
        </span>
        <span className='max-lg:hidden'>
          <ImportItemBadge item={item} />
        </span>
        <Button
          type='button'
          variant='ghost'
          size='icon'
          aria-label='閉じる'
          disabled={busy}
          onClick={close}
        >
          <X size={16} />
        </Button>
      </div>
      <div className='min-h-0 flex-1 overflow-y-auto px-6 max-lg:px-4'>
        {note !== null &&
          (note.isWarning ? (
            <WarningNote>{note.text}</WarningNote>
          ) : (
            <p className='text-xs font-medium text-muted-foreground'>{note.text}</p>
          ))}
        <ul key={item.id} className='mt-3'>
          {work.map((member) => {
            const row = rows.find(({ id }) => id === member.id);
            return (
              row && (
                <ArrangementMemberRow
                  key={member.id}
                  member={member}
                  row={row}
                  place={places.get(member.id) ?? member.name}
                  sameAs={sameAsText(member, work, places)}
                  canBePage={canBePageOf(member, rows, work)}
                  revision={revision}
                  disabled={busy}
                  onRole={arrangement.setRole}
                  onLabel={arrangement.setLabel}
                />
              )
            );
          })}
        </ul>
        <div className='flex flex-col gap-1 border-t border-border py-3'>
          <Eyebrow>できあがる作品</Eyebrow>
          <p className='text-sm font-semibold'>{arrangementResult(rows, work)}</p>
          {problem !== null && (
            <p role='alert' className='text-xs font-medium text-destructive'>
              {problem}
            </p>
          )}
        </div>
        {/* 文字だけのボタンなので、内側の余白の分だけ左へ寄せて上の文と頭をそろえる */}
        <div className='-ml-3 pb-4'>
          <TargetSearch
            key={`search:${item.id}`}
            itemId={item.id}
            initialQuery={item.parsedTitle ?? item.externalId ?? ''}
            onPick={arrangement.pickTarget}
            disabled={busy}
          />
        </div>
      </div>
      <div className='flex flex-wrap items-center justify-end gap-2 border-t border-border px-6 py-3 max-lg:px-4'>
        <span className='text-xs font-medium text-muted-foreground max-lg:hidden'>
          ↑↓ で前後の作品へ
        </span>
        <Button type='button' variant='outline' disabled={busy} onClick={arrangement.onSkip}>
          <KeyHint>S</KeyHint>
          {item.decision === 'skip' ? '飛ばすのをやめる' : '飛ばす'}
        </Button>
        <Button
          type='button'
          size='lg'
          className='max-lg:flex-1'
          disabled={busy || problem !== null}
          onClick={arrangement.onConfirm}
        >
          {isChanged ? 'この構成で確定して次へ' : confirmWorkLabel(item)}
          <KeyHint>Enter</KeyHint>
        </Button>
      </div>
    </UnifiedModal>
  );
}
