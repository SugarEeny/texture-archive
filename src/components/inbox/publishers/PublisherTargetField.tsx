import { memo } from 'react';
import { Button } from '@/components/ui/button';
import type { PublisherInboxItem } from '../../../services/api/inboxPublishersApi';
import {
  publisherRowTag,
  type PublisherRowTag,
  type PublisherSelection
} from '../../../utils/publishers/publisherInboxView';
import { PublisherSelect } from './PublisherSelect';

interface Props {
  item: PublisherInboxItem;
  selection: PublisherSelection | null;
  options: readonly { id: number; name: string; nameReading: string | null; aliases: string[] }[];
  /** 選択肢を取れているか（取れていなければ選択欄がそう伝える） */
  optionsLoaded: boolean;
  onSelect: (ref: { id: number; name: string }) => void;
  /** 届いた名前で Publisher を作る（処理は呼び出し側） */
  onCreate: () => void;
  creating?: boolean;
  /** 行のエラー（作成の 409 など） */
  error?: string | null;
  disabled?: boolean;
}

const TAG_LABEL: Record<Exclude<PublisherRowTag, 'none'>, string> = {
  name: '本名で一致',
  alias: '別名で一致',
  confirmed: '確定済み',
  created: '新しく作成'
};

/**
 * 表の「対応先」セル。選択欄 + 一致の種類 / 状態の文言 + （候補なしのとき）作成ボタンと警告の注記。
 * 作成ボタンは**候補 0 件かつ未選択**のときだけ（候補がある行は選ぶだけで足りる）。
 */
export const PublisherTargetField = memo(function PublisherTargetField({
  item,
  selection,
  options,
  optionsLoaded,
  onSelect,
  onCreate,
  creating = false,
  error = null,
  disabled = false
}: Props) {
  const tag = publisherRowTag(item, selection);
  const { candidate } = item;
  const aliasHint =
    selection && candidate?.via === 'alias' && selection.id === candidate.id ? item.name : null;
  const canCreate = selection === null && candidate === null;

  return (
    <div className='flex min-w-0 flex-col gap-1'>
      <PublisherSelect
        selected={selection}
        aliasHint={aliasHint}
        candidate={candidate}
        options={options}
        onSelect={onSelect}
        unavailable={!optionsLoaded}
        disabled={disabled}
      />
      {tag !== null && tag !== 'none' && (
        <span className='text-[11px] text-muted-foreground'>{TAG_LABEL[tag]}</span>
      )}
      {canCreate && (
        <div className='flex flex-wrap items-center gap-2'>
          <Button
            type='button'
            variant='outline'
            size='sm'
            disabled={disabled || creating}
            onClick={onCreate}
            className='max-w-full shrink-0'
          >
            <span className='truncate'>{`「${item.name}」で作る`}</span>
          </Button>
          <span className='text-[11px] text-warning'>候補なし。選ぶと確定</span>
        </div>
      )}
      {error && <p className='text-xs text-destructive'>{error}</p>}
    </div>
  );
});
