import { memo } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { DESTRUCTIVE_OUTLINE_CLASS } from '../../common/destructiveStyles';
import type {
  PublisherFillDto,
  PublisherInboxItem
} from '../../../services/api/inboxPublishersApi';
import type { PublisherSelection } from '../../../utils/publishers/publisherInboxView';
import { fillLabels } from '../../../utils/publishers/publisherFillFor';
import { PublisherTargetField } from './PublisherTargetField';

export interface PublisherOptionLike {
  id: number;
  name: string;
  nameReading: string | null;
  iconPath: string | null;
  aliases: string[];
}

/** 行の操作。どれも item を受ける（行側で item を束ねるので、親は安定した関数を 1 つ渡せばよい） */
export interface PublisherRowHandlers {
  onSelect: (item: PublisherInboxItem, ref: { id: number; name: string }) => void;
  onCreate: (item: PublisherInboxItem) => void;
  onConfirm: (item: PublisherInboxItem) => void;
  /** 届いたプロフィールの削除を求める（確認ダイアログは親が出す） */
  onDelete: (item: PublisherInboxItem) => void;
  /** 選択モードでのチェックの切り替え */
  onToggle: (item: PublisherInboxItem) => void;
}

interface Props extends PublisherRowHandlers {
  item: PublisherInboxItem;
  selection: PublisherSelection | null;
  /** 今の選択へ確定したら入る項目（`publisherFillFor`） */
  fill: PublisherFillDto | null;
  options: readonly PublisherOptionLike[];
  optionsLoaded: boolean;
  canConfirm: boolean;
  /** 作成中・確定中（作成ボタンを押せなくする） */
  busy: boolean;
  error: string | null;
  /** 選択モード。行頭にチェック列を出し、確定・削除ボタンは出さない */
  selectMode?: boolean;
  checked?: boolean;
}

/**
 * 1 つの DOM を `@container`（表側 = `PublisherInboxTable`）の幅で切り替える。
 * PC: 6 列の表の行 / 狭いとき（`@max-4xl`）: 3 段のカード（1 段目 = アイコン・名前・サイト、
 * 2 段目 = 対応先、3 段目 = 反映内容 + 確定）。切り替えは `grid-template-areas` だけ。
 * 画面が長いので `content-visibility:auto`。`contain-intrinsic-size` は中身（padding・枠線を除く）の実測の高さで、
 * PC の 1 行は 57px、狭いときの 3 段カードは 153px（2026-10-24 に実機で測定）。
 */
export const PublisherInboxRow = memo(function PublisherInboxRow({
  item,
  selection,
  fill,
  options,
  optionsLoaded,
  canConfirm,
  busy,
  error,
  onSelect,
  onCreate,
  onConfirm,
  onDelete,
  onToggle,
  selectMode = false,
  checked = false
}: Props) {
  const labels = fillLabels(fill);
  return (
    <div
      className={cn(
        'grid items-center gap-4 border-b border-border px-4 py-3 [content-visibility:auto] [contain-intrinsic-size:auto_57px]',
        '@max-4xl:gap-2 @max-4xl:[contain-intrinsic-size:auto_153px]',
        selectMode
          ? "grid-cols-[20px_40px_minmax(0,1fr)_72px_280px_128px_64px] [grid-template-areas:'ckb_icon_name_site_target_fill_act'] @max-4xl:grid-cols-[20px_40px_minmax(0,1fr)_auto] @max-4xl:[grid-template-areas:'ckb_icon_name_site'_'target_target_target_target'_'fill_fill_fill_fill']"
          : "grid-cols-[40px_minmax(0,1fr)_72px_280px_128px_154px] [grid-template-areas:'icon_name_site_target_fill_act'] @max-4xl:grid-cols-[40px_minmax(0,1fr)_auto] @max-4xl:[grid-template-areas:'icon_name_site'_'target_target_target'_'fill_fill_act']",
        checked && 'bg-primary-soft'
      )}
    >
      {selectMode && (
        <div className='[grid-area:ckb]'>
          <Checkbox
            className='size-4.5'
            checked={checked}
            onCheckedChange={() => onToggle(item)}
            aria-label={`${item.name}を選択`}
          />
        </div>
      )}
      <div className='[grid-area:icon]'>
        {item.iconUrl ? (
          <img
            src={item.iconUrl}
            alt=''
            className='size-10 rounded-sm bg-muted object-contain'
            loading='lazy'
          />
        ) : (
          <span
            aria-hidden
            className='flex size-10 items-center justify-center rounded-sm border border-dashed border-border-strong text-sm text-muted-foreground'
          >
            {Array.from(item.name)[0] ?? ''}
          </span>
        )}
      </div>
      <div className='min-w-0 [grid-area:name]'>
        <p className={cn('truncate text-sm font-bold', checked && 'text-primary')}>{item.name}</p>
        <p className='truncate text-xs text-muted-foreground'>{item.nameReading ?? '読みなし'}</p>
      </div>
      <div className='min-w-0 justify-self-start [grid-area:site] @max-4xl:justify-self-end'>
        <span className='inline-block max-w-full truncate rounded-full bg-muted px-2 text-[11px] leading-[22px] text-muted-foreground'>
          {item.platform}
        </span>
      </div>
      <div className='min-w-0 [grid-area:target]'>
        <PublisherTargetField
          item={item}
          selection={selection}
          options={options}
          optionsLoaded={optionsLoaded}
          onSelect={(ref) => onSelect(item, ref)}
          onCreate={() => onCreate(item)}
          creating={busy}
          error={error}
        />
      </div>
      <ul className='min-w-0 text-xs text-muted-foreground [grid-area:fill]'>
        {labels.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      {!selectMode && (
        <div className='flex items-center gap-2 justify-self-end [grid-area:act]'>
          <Button
            type='button'
            variant='outline'
            size='sm'
            className='@max-4xl:h-10 @max-4xl:px-6'
            disabled={!canConfirm}
            onClick={() => onConfirm(item)}
          >
            確定
          </Button>
          <Button
            type='button'
            variant='outline'
            size='sm'
            aria-label='届いたプロフィールを削除'
            className={cn(DESTRUCTIVE_OUTLINE_CLASS, '@max-4xl:h-10 @max-4xl:px-3')}
            onClick={() => onDelete(item)}
          >
            <Trash2 size={14} />
            削除
          </Button>
        </div>
      )}
    </div>
  );
});
