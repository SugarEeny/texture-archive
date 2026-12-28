import { memo } from 'react';
import { Link } from 'react-router-dom';
import { Check, SearchX, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';

type Props =
  | { kind: 'none' }
  | { kind: 'filtered'; onClearFilters: () => void }
  | { kind: 'allDone'; showDone: boolean; onShowDoneChange: (next: boolean) => void };

const BOX =
  'flex flex-col items-center gap-2 rounded-xl border border-border px-6 py-10 text-center';

/**
 * クリエイターの取り込みページの空の状態（docs/design_system.md §7.8: アイコン + 文言 + 次の一手）。
 * - none: 決済・プラン・プロフィールのどれも届いていない。次の一手は「作品の取り込みへ」
 * - filtered: 検索語・プラットフォーム・未処理の種類で 0 件。次の一手は「絞り込みを外す」（表示トグルは残す）
 * - allDone: 未処理の人がいない。次の一手は「処理済みも表示」のスイッチ
 */
export const CreatorsEmptyState = memo(function CreatorsEmptyState(props: Props) {
  if (props.kind === 'none') {
    return (
      <div className={BOX}>
        <Users className='size-8 text-muted-foreground' aria-hidden />
        <p className='text-sm font-semibold'>取り込めるクリエイターはまだいません</p>
        <p className='text-xs text-muted-foreground'>
          ブラウザ拡張が決済履歴・プラン・プロフィールを送ると、ここにクリエイターが並ぶ。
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
        <p className='text-sm font-semibold'>条件に合うクリエイターはいません</p>
        <p className='text-xs text-muted-foreground'>
          検索語・プラットフォーム・未処理の種類の絞り込みを外すと表示されます。
        </p>
        <Button
          type='button'
          variant='outline'
          size='sm'
          className='mt-2'
          onClick={props.onClearFilters}
        >
          絞り込みを外す
        </Button>
      </div>
    );
  }
  return (
    <div className={BOX}>
      <Check className='size-8 text-muted-foreground' aria-hidden />
      <p className='text-sm font-semibold'>すべて処理済みです</p>
      <label className='mt-2 flex items-center gap-2 text-sm text-muted-foreground'>
        <Switch
          checked={props.showDone}
          onCheckedChange={props.onShowDoneChange}
          aria-label='処理済みも表示'
        />
        <span aria-hidden>処理済みも表示</span>
      </label>
    </div>
  );
});
