import { ExternalLink, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import { SquareThumb } from '../../common/SquareThumb';
import { DESTRUCTIVE_OUTLINE_CLASS } from '../../common/destructiveStyles';
import { PlatformProvisionalBadge } from '../../PlatformProvisionalBadge';
import { CollectedStatusBadge } from '../CollectedStatusBadge';
import { collectedTitleOf } from '../../../utils/collected/collectedRoutes';
import { collectedCreateBlock } from '../../../utils/collected/collectedFileSetGroupView';
import { COLLECTED_FILE_SET_WORDING } from '../../../utils/collected/collectedFileSetView';
import { cn } from '../../../lib/utils';
import type { CollectedItem } from '../../../services/api/inboxApi';

/** 見出しの操作。パネルは使わずここへ流すだけなので 1 つにまとめて受け渡す */
export interface CollectedHeadActions {
  onCreate: (item: CollectedItem) => void;
  onLink: (item: CollectedItem) => void;
  /** SP は上部バーの削除に譲るため null を渡して隠せる（呼び出し側が画面幅で決める） */
  onDelete: ((item: CollectedItem) => void) | null;
}

interface Props {
  item: CollectedItem;
  actions: CollectedHeadActions;
}

/** バッジの共通形（design_system 7.3。CollectedStatusBadge.tsx と同じ値） */
const UNLINKED_PILL =
  'inline-flex h-5.5 items-center whitespace-nowrap rounded-full bg-muted px-2 text-[11px] font-medium text-muted-foreground';

/**
 * 右パネルの見出し（サムネ・鍵・状態・題名・商品ページ）+ 操作（作品を作る / 既存作品へ）。
 *
 * 「未紐付け」pill は一覧の行では出さない（`CollectedStatusBadge` は紐付け済み/壊れているの
 * 2つしか返さない）が、パネルは選択中の1件について状態を言葉で言い切る場所なのでここだけ足す。
 *
 * レイアウトは CSS grid。切り替えは**画面の幅ではなく見出し自身の幅**（`@container`、28rem = 448px）で行う。
 * PC でもサイドバーを開いた 1024〜1279px では詳細の列が 246〜500px しかなく、横 1 行だと操作ボタンがはみ出すため。
 * 広いとき: サムネが `@md:row-span-2` で左列を2行分占め、分類・題名・リンクが1行目の右列、操作行は右列の2行目。
 * 狭いとき（SP・PC の狭い列）: 操作行を2列とも占めて下に積む（承認済みデザイン案 A の SP の形）。
 * 削除（PC のみ渡る）は狭いときは次の行の右端に置く
 */
export function CollectedDetailHead({ item, actions }: Props) {
  const { onCreate, onLink, onDelete } = actions;
  const isUnlinked = item.linkedContent === null && item.missing.length === 0;
  const isLinked = item.linkedContent !== null;
  // 紐付け済みは「作品を作る」が無いので注記も出さない
  const createBlock = isLinked ? null : collectedCreateBlock(item.fileSetGroups);
  return (
    <div className='@container'>
      <div className='grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 @md:gap-x-4'>
        <SquareThumb
          src={item.thumbnailUrl}
          alt={collectedTitleOf(item)}
          className='size-16 rounded-lg @md:size-24 @md:row-span-2'
          iconSize={28}
        />
        <div className='flex min-w-0 flex-col gap-2'>
          <div className='flex flex-wrap items-center gap-2'>
            <span className='text-xs font-medium tabular-nums text-muted-foreground @max-md:min-w-0 @max-md:truncate'>
              {item.platform} · {item.externalId}
            </span>
            {item.platformProvisional && <PlatformProvisionalBadge />}
            <CollectedStatusBadge item={item} />
            {isUnlinked && <span className={UNLINKED_PILL}>未紐付け</span>}
          </div>
          <p className='line-clamp-2 text-base font-semibold break-all'>{collectedTitleOf(item)}</p>
          <a
            href={item.url}
            target='_blank'
            rel='noopener noreferrer'
            className='inline-flex w-fit items-center gap-1 text-xs font-medium text-primary hover:underline'
          >
            商品ページを開く
            <ExternalLink size={14} />
          </a>
        </div>
        <div className='col-span-2 mt-6 grid grid-cols-2 gap-2 @md:col-span-1 @md:col-start-2 @md:mt-2 @md:flex'>
          {!isLinked && (
            <Button
              type='button'
              disabled={createBlock === 'receiving'}
              onClick={() => onCreate(item)}
              className='@max-md:h-10'
            >
              作品を作る
            </Button>
          )}
          <Button
            type='button'
            variant='outline'
            onClick={() => onLink(item)}
            className={cn('@max-md:h-10', isLinked && '@max-md:col-span-2')}
          >
            既存作品へ
          </Button>
          {/* 削除は作る導線と取り違えないよう、間を空けて右端へ置く（承認済みデザイン案 A） */}
          {onDelete && (
            <Button
              type='button'
              variant='outline'
              aria-label='この採録を削除'
              onClick={() => onDelete(item)}
              className={cn(
                '@max-md:col-span-2 @max-md:h-10 @max-md:justify-self-end @md:ml-auto',
                DESTRUCTIVE_OUTLINE_CLASS
              )}
            >
              <Trash2 size={16} />
              削除
            </Button>
          )}
        </div>
        {createBlock && <CreateBlockNote block={createBlock} />}
      </div>
    </div>
  );
}

const NOTE_POSITION = 'col-span-2 mt-2 @md:col-span-1 @md:col-start-2';

/** 「作品を作る」の注記。受信中は押せない旨（静かな文字）、受信待ちは警告（面は敷かない） */
function CreateBlockNote({ block }: { block: 'receiving' | 'waiting' }) {
  const text = COLLECTED_FILE_SET_WORDING.createBlocked[block];
  if (block === 'waiting') {
    return (
      <p
        className={`${NOTE_POSITION} rounded-lg border border-warning px-3 py-2 text-xs text-warning`}
      >
        {text}
      </p>
    );
  }
  return (
    <p className={`${NOTE_POSITION} flex items-center gap-1.5 text-xs text-muted-foreground`}>
      <BrandSpinner size={12} />
      {text}
    </p>
  );
}
