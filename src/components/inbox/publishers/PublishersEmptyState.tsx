import { memo } from 'react';
import { Link } from 'react-router-dom';
import { Check, SearchX, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';

type Props =
  | { kind: 'none' }
  | { kind: 'filtered'; onClearSearch: () => void }
  | { kind: 'allDone'; showConfirmed: boolean; onShowConfirmedChange: (next: boolean) => void };

const BOX =
  'flex flex-col items-center gap-2 rounded-xl border border-border px-6 py-10 text-center';

/**
 * パブリッシャーの取り込みページの空の状態（docs/design_system.md §7.8: アイコン + 文言 + 次の一手）。
 * - none: プロフィールが 1 件も届いていない。次の一手は「作品の取り込みへ」
 * - filtered: 検索語で 0 件。次の一手は「検索を消す」
 * - allDone: 未確定が無い。次の一手は「確定済みも表示」のスイッチ
 */
export const PublishersEmptyState = memo(function PublishersEmptyState(props: Props) {
  if (props.kind === 'none') {
    return (
      <div className={BOX}>
        <Users className='size-8 text-muted-foreground' aria-hidden />
        <p className='text-sm font-semibold'>取り込めるパブリッシャーはまだありません</p>
        <p className='text-xs text-muted-foreground'>
          ブラウザ拡張がパブリッシャーのプロフィールを送ると、ここに並びます。
        </p>
        <Button asChild variant='outline' size='sm' className='mt-2'>
          <Link to='/inbox'>作品の取り込みへ</Link>
        </Button>
      </div>
    );
  }
  if (props.kind === 'filtered') {
    return (
      <div className={BOX}>
        <SearchX className='size-8 text-muted-foreground' aria-hidden />
        <p className='text-sm font-semibold'>条件に合うパブリッシャーはいません</p>
        <Button
          type='button'
          variant='outline'
          size='sm'
          className='mt-2'
          onClick={props.onClearSearch}
        >
          検索を消す
        </Button>
      </div>
    );
  }
  return (
    <div className={BOX}>
      <Check className='size-8 text-muted-foreground' aria-hidden />
      <p className='text-sm font-semibold'>すべて確定済みです</p>
      <label className='mt-2 flex items-center gap-2 text-sm text-muted-foreground'>
        <Switch
          checked={props.showConfirmed}
          onCheckedChange={props.onShowConfirmedChange}
          aria-label='確定済みも表示'
        />
        <span aria-hidden>確定済みも表示</span>
      </label>
    </div>
  );
});
