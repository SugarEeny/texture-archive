import { SquareThumb } from '@/components/common/SquareThumb';
import { Button } from '@/components/ui/button';
import type { FolderImportItemDto, FolderImportWorkMemberDto } from '@/types/folderImport';
import {
  canRegisterAsNew,
  importItemDestination,
  lockedReason
} from '@/utils/folderImport/importItemView';
import {
  confirmWorkLabel,
  excludedText,
  missingPagesOf,
  pageRangesLabel,
  workCountLabel,
  workNote,
  workPlaces
} from '@/utils/folderImport/workView';
import { ImportItemBadge } from '../ImportItemBadge';
import { WarningNote } from '../WarningNote';
import { KeyHint } from './KeyHint';
import { LockedNote } from './LockedNote';
import type { MatchDetailActions } from './MatchDetailPanel';
import { WorkMemberSection } from './WorkMemberSection';

/** 1 か所ごとにファイルを読みに行くので、右の列に並べる数を抑える */
const MAX_SECTIONS = 8;

interface Props {
  item: FolderImportItemDto;
  /** 「ID が一致 1 / 18,204」 */
  position: string;
  revision: number;
  busy: boolean;
  actions: Pick<MatchDetailActions, 'onConfirm' | 'onRegisterNew' | 'onSkip'> & {
    onEdit: () => void;
  };
}

/** 役割の札と、その右に出す場所 */
function sectionTexts(
  member: FolderImportWorkMemberDto,
  place: string,
  isJoined: boolean
): { label: string; detail: string } {
  const detail = `${place} ・ ${workCountLabel([member])}`;
  if (member.role === 'variant') {
    return { label: `バリアント「${member.variantLabel ?? ''}」`, detail };
  }
  const name = member.role === 'main' ? '本体' : '続き';
  const ranges = isJoined ? pageRangesLabel(member) : null;
  return { label: ranges === null ? name : `${name} ${ranges}`, detail };
}

/** 複数の場所のファイルをまとめた 1 作品の、構成の確認（承認済みの案 B の右の列）。ここでは読むだけ */
export function WorkDetailPanel({ item, position, revision, busy, actions }: Props) {
  const { work } = item;
  const places = workPlaces(work);
  const destination = importItemDestination(item);
  const externalId = item.externalId ?? item.target?.externalId ?? null;
  const locked = lockedReason(item);
  const note = locked === null ? workNote(item) : null;
  const missing = missingPagesOf(item);
  const active = work.filter(({ role }) => role !== 'same' && role !== 'excluded');
  const leftOut = work.filter(({ role }) => role === 'same' || role === 'excluded');
  const isJoined = work.some(({ role }) => role === 'page');
  const hiddenCount = active.length - MAX_SECTIONS;

  return (
    <div className='flex flex-col gap-3'>
      <div className='flex items-center justify-between gap-2'>
        <ImportItemBadge item={item} />
        <span className='text-xs font-medium tabular-nums text-muted-foreground'>{position}</span>
      </div>
      <div className='flex items-center gap-3'>
        <SquareThumb
          src={destination.thumbnailUrl}
          alt=''
          className='size-14 shrink-0 rounded-sm'
          iconSize={24}
        />
        <div className='min-w-0 flex-1'>
          <p className='truncate text-base font-semibold'>{destination.title}</p>
          <p className='truncate text-xs font-medium text-muted-foreground'>
            {[destination.detail, externalId === null ? null : `ID ${externalId}`]
              .filter((part) => part !== null)
              .join(' ・ ')}
          </p>
        </div>
      </div>
      {item.state === 'failed' && locked === null && (
        <p className='text-xs font-medium text-destructive'>{item.errorMessage}</p>
      )}
      {note !== null &&
        (note.isWarning ? (
          <WarningNote>{note.text}</WarningNote>
        ) : (
          <p className='text-xs font-medium text-muted-foreground'>{note.text}</p>
        ))}
      {active.slice(0, MAX_SECTIONS).map((member) => (
        <WorkMemberSection
          key={member.id}
          member={member}
          {...sectionTexts(member, places.get(member.id) ?? member.name, isJoined)}
          revision={revision}
        />
      ))}
      {hiddenCount > 0 && (
        <p className='text-xs font-medium text-muted-foreground'>ほか {hiddenCount} か所</p>
      )}
      {missing !== null && (
        <span className='self-start rounded-full border border-warning px-2 text-[11px] leading-5 font-medium text-warning'>
          {missing} なし
        </span>
      )}
      {leftOut.map((member) => (
        <p
          key={member.id}
          className='border-t border-border pt-2 text-xs font-medium text-muted-foreground'
        >
          {excludedText(member, work, places)}
        </p>
      ))}
      {locked !== null ? (
        <LockedNote item={item} reason={locked} />
      ) : (
        <>
          <div className='flex gap-2'>
            <Button
              type='button'
              variant='outline'
              size='sm'
              className='flex-1'
              disabled={busy}
              onClick={actions.onEdit}
            >
              <KeyHint>E</KeyHint>
              構成を直す
            </Button>
            {canRegisterAsNew(item) && (
              <Button
                type='button'
                variant='outline'
                size='sm'
                className='flex-1'
                disabled={busy}
                onClick={actions.onRegisterNew}
              >
                <KeyHint>N</KeyHint>
                新規で登録
              </Button>
            )}
            <Button
              type='button'
              variant='outline'
              size='sm'
              className='flex-1'
              disabled={busy}
              onClick={actions.onSkip}
            >
              <KeyHint>S</KeyHint>
              {item.decision === 'skip' ? '飛ばすのをやめる' : '飛ばす'}
            </Button>
          </div>
          <Button type='button' size='lg' disabled={busy} onClick={actions.onConfirm}>
            {confirmWorkLabel(item)}
            <KeyHint>Enter</KeyHint>
          </Button>
        </>
      )}
    </div>
  );
}
