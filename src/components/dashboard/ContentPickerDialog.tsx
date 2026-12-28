import { memo, useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { UnifiedModal } from '../UnifiedModal';
import { SearchInput } from '../common/SearchInput';
import { RowThumbnail } from '../contents/RowThumbnail';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { getAuthorLabel } from '../../utils/contentDisplay';
import { api } from '../../services/api';
import { logger } from '../../utils/logger';
import { cn } from '@/lib/utils';
import type { Content } from '../../types/ui';

/**
 * 作品を1つ選ぶダイアログ。ダッシュボードの単体作品ウィジェットと、採録一覧の「既存作品へ」から使う。
 *
 * **専用エンドポイントは作らない**: 検索は作品一覧と同じ `GET /api/contents` に
 * `searchQuery` を載せるだけで足りる（サジェスト API は作者・タグまで混ざるので使わない）。
 * 全件は返させず {@link CONTENT_PICKER_MAX_RESULTS} 件で頭打ちにし、絞り込みは検索欄に委ねる。
 * 仮想化はしない — 上限を切ってある以上、DOM は最大でもこの件数で収まる。
 */

/** 1度に出す最大件数。これを超えたら検索で絞ってもらう */
export const CONTENT_PICKER_MAX_RESULTS = 60;

/** 打鍵のたびに投げないための待ち時間(ms) */
const SEARCH_DEBOUNCE_MS = 300;

/** 取得中に敷く骨格の数。1画面に収まる程度で足りる */
const SKELETON_COUNT = 10;

const GRID_CLASS = 'grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 現在選ばれている作品。選択済みが一覧のどれか分かるようにするためだけに使う */
  selectedId?: number | null;
  /** 選んだ作品の中身も渡す（採録の「既存作品へ」が編集ページの種別を platformType から採る） */
  onSelect: (contentId: number, content: Content) => void;
}

interface ItemProps {
  content: Content;
  isSelected: boolean;
  onSelect: (contentId: number, content: Content) => void;
}

/**
 * 候補1件。サムネは一覧の静止サムネ（RowThumbnail）をそのまま使う
 * （サムネ無しは種別プレースホルダーへ落ちる挙動も含めて一覧と揃う）。
 */
const PickerItem = memo(function PickerItem({ content, isSelected, onSelect }: ItemProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <button
      type='button'
      aria-pressed={isSelected}
      onClick={() => onSelect(content.id, content)}
      className={cn(
        'flex flex-col gap-1 rounded-lg p-1 text-left transition-colors hover:bg-accent',
        isSelected && 'bg-primary/10 ring-2 ring-primary'
      )}
    >
      <RowThumbnail
        product={content}
        imgError={imgError}
        onImgError={() => setImgError(true)}
        className='aspect-square w-full'
        iconSize={28}
      />
      <span className='line-clamp-2 text-xs font-medium'>{content.title}</span>
      <span className='line-clamp-1 text-[11px] text-muted-foreground'>
        {getAuthorLabel(content)}
      </span>
    </button>
  );
});

/** 取得中の骨格。実項目と同じ「正方サムネ + 2行」で組み、切り替わった瞬間に高さを跳ねさせない */
function PickerSkeleton() {
  return (
    <div data-testid='content-picker-skeleton' aria-hidden='true' className='flex flex-col gap-1'>
      <div className='aspect-square w-full animate-pulse rounded-md bg-muted' />
      <div className='h-4 w-3/4 animate-pulse rounded bg-muted' />
      <div className='h-3 w-1/2 animate-pulse rounded bg-muted' />
    </div>
  );
}

/**
 * 検索と一覧の本体。**開いている間だけマウントされる**（UnifiedModal の中身は
 * Radix Portal が閉状態で描かない）ので、開き直すたびに検索語が空へ戻り、
 * 閉じている間は取得も走らない。状態のリセットを effect で書かずに済む形。
 */
function ContentPickerBody({ selectedId, onSelect }: Omit<Props, 'open' | 'onOpenChange'>) {
  const [query, setQuery] = useState('');
  const searchKey = useDebouncedValue(query, SEARCH_DEBOUNCE_MS).trim();
  // 取得結果は「どの検索語のものか」と対で持つ。こうすると読み込み中フラグを
  // effect の中で立てる必要がなく（＝カスケードレンダーを作らず）、
  // 検索語を変えた瞬間から自動的に読み込み中になる
  const [loaded, setLoaded] = useState<{ key: string; items: Content[] } | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .getContents({
        searchQuery: searchKey || undefined,
        page: 1,
        pageSize: CONTENT_PICKER_MAX_RESULTS
      })
      .then((res) => {
        if (!cancelled) setLoaded({ key: searchKey, items: res.items });
      })
      .catch((err: unknown) => {
        logger.error('dashboard', '作品候補の取得に失敗しました', err, { searchKey });
        if (!cancelled) setFailedKey(searchKey);
      });
    return () => {
      cancelled = true;
    };
  }, [searchKey]);

  const hasFailed = failedKey === searchKey;
  const items = loaded?.key === searchKey ? loaded.items : null;

  let body: ReactNode;
  if (hasFailed) {
    body = <p className='py-8 text-center text-sm text-destructive'>作品の取得に失敗しました</p>;
  } else if (items === null) {
    body = (
      <div className={GRID_CLASS}>
        {Array.from({ length: SKELETON_COUNT }, (_, i) => (
          <PickerSkeleton key={i} />
        ))}
      </div>
    );
  } else if (items.length === 0) {
    body = (
      <p className='py-8 text-center text-sm text-muted-foreground'>
        {searchKey ? '該当する作品がありません' : '作品がありません'}
      </p>
    );
  } else {
    body = (
      <div className={GRID_CLASS}>
        {items.map((content) => (
          <PickerItem
            key={content.id}
            content={content}
            isSelected={content.id === selectedId}
            onSelect={onSelect}
          />
        ))}
      </div>
    );
  }

  return (
    <>
      <SearchInput
        value={query}
        onChange={setQuery}
        onClear={() => setQuery('')}
        placeholder='作品名で検索...'
        className='max-w-none'
      />
      <div className='min-h-0 flex-1 overflow-y-auto'>{body}</div>
    </>
  );
}

export function ContentPickerDialog({ open, onOpenChange, selectedId, onSelect }: Props) {
  // PickerItem は memo で包んである。毎レンダー新しい関数を渡すと浅い比較が必ず外れ、
  // 打鍵のたびに候補全件が再描画される（memo を置いた意味が無くなる）
  const handleSelect = useCallback(
    (contentId: number, content: Content) => {
      onSelect(contentId, content);
      onOpenChange(false);
    },
    [onSelect, onOpenChange]
  );

  return (
    <UnifiedModal
      open={open}
      onOpenChange={onOpenChange}
      className='flex h-[80vh] w-full max-w-3xl flex-col gap-3 p-4 sm:p-6'
    >
      <DialogHeader>
        <DialogTitle>作品を選ぶ</DialogTitle>
      </DialogHeader>
      <ContentPickerBody selectedId={selectedId} onSelect={handleSelect} />
      <DialogFooter>
        <Button variant='outline' onClick={() => onOpenChange(false)}>
          キャンセル
        </Button>
      </DialogFooter>
    </UnifiedModal>
  );
}
