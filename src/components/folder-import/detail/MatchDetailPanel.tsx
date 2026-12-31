import { Button } from '@/components/ui/button';
import type { FolderImportItemDto, FolderImportTargetDto } from '@/types/folderImport';
import {
  canRegisterAsNew,
  importTargetKey,
  lockedReason
} from '@/utils/folderImport/importItemView';
import { Eyebrow } from '../Eyebrow';
import { ImportItemBadge } from '../ImportItemBadge';
import { WarningNote } from '../WarningNote';
import { KeyHint } from './KeyHint';
import { LockedNote } from './LockedNote';
import { SourceFiles } from './SourceFiles';
import { TargetChoiceList } from './TargetChoiceList';
import { TargetSearch } from './TargetSearch';

export interface MatchDetailActions {
  onChoose: (key: string) => void;
  /** 検索で見つけた相手を候補に足して選ぶ */
  onFound: (target: FolderImportTargetDto) => void;
  onConfirm: () => void;
  onRegisterNew: () => void;
  onSkip: () => void;
}

interface Props {
  item: FolderImportItemDto;
  /** 「似ている 1 / 3,127」 */
  position: string;
  revision: number;
  choices: readonly FolderImportTargetDto[];
  chosenKey: string | null;
  busy: boolean;
  actions: MatchDetailActions;
}

/** 候補が 1 つも無いときの説明 */
function noChoiceText({ matchKind, externalId, waitingHint }: FolderImportItemDto): string {
  if (matchKind !== 'waiting') return '題名の近い採録や作品はありません';
  const id = `ID ${externalId ?? ''}`;
  // 採録はあるのに照合できていないとき、「ありません」と言い切らない
  return waitingHint === null
    ? `${id} の採録も、登録済みの作品もありません`
    : `${id} は、まだどの採録とも照合できていません`;
}

/** 1 件の照合を確かめて決める（PC は右の列、SP は 1 画面） */
export function MatchDetailPanel({
  item,
  position,
  revision,
  choices,
  chosenKey,
  busy,
  actions
}: Props) {
  const locked = lockedReason(item);
  const isConfirmed =
    item.decision === 'target' &&
    item.target !== null &&
    importTargetKey(item.target) === chosenKey;
  return (
    <div className='flex flex-col gap-4'>
      <div className='flex items-center justify-between gap-2'>
        <ImportItemBadge item={item} />
        <span className='text-xs font-medium tabular-nums text-muted-foreground'>{position}</span>
      </div>
      <SourceFiles key={item.id} item={item} revision={revision} />
      {locked !== null ? (
        <LockedNote item={item} reason={locked} />
      ) : (
        <>
          {item.state === 'failed' && (
            <p className='text-xs font-medium text-destructive'>{item.errorMessage}</p>
          )}
          {item.reviewReason !== null && <WarningNote>{item.reviewReason}</WarningNote>}
          {item.waitingHint !== null && (
            <WarningNote>
              {item.waitingHint.message}。{item.waitingHint.action}
            </WarningNote>
          )}
          <section className='flex flex-col gap-2'>
            <Eyebrow>候補</Eyebrow>
            {choices.length > 0 ? (
              <TargetChoiceList
                choices={choices}
                value={chosenKey}
                onChange={actions.onChoose}
                disabled={busy}
              />
            ) : (
              <p className='text-xs font-medium text-muted-foreground'>{noChoiceText(item)}</p>
            )}
          </section>
          <div className='flex flex-wrap items-center gap-2'>
            <TargetSearch
              key={item.id}
              itemId={item.id}
              initialQuery={item.parsedTitle ?? item.externalId ?? ''}
              onPick={actions.onFound}
              disabled={busy}
            />
            {/* 狭い幅で折り返すときは 2 つ一緒に次の行へ送る */}
            <div className='ml-auto flex gap-2'>
              {canRegisterAsNew(item) && (
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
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
                disabled={busy}
                onClick={actions.onSkip}
              >
                <KeyHint>S</KeyHint>
                {item.decision === 'skip' ? '飛ばすのをやめる' : '飛ばす'}
              </Button>
            </div>
          </div>
          {choices.length > 0 && (
            <>
              <Button
                type='button'
                size='lg'
                disabled={busy || chosenKey === null}
                onClick={actions.onConfirm}
              >
                {isConfirmed ? 'この作品で確定済み・次へ' : 'この作品で確定して次へ'}
                <KeyHint>Enter</KeyHint>
              </Button>
              <p className='text-center text-[11px] font-medium text-muted-foreground max-lg:hidden'>
                数字で候補を選択 ・ ↑↓ で前後へ移動
              </p>
            </>
          )}
        </>
      )}
    </div>
  );
}
