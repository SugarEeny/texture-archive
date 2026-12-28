import { memo } from 'react';
import { Badge } from '@/components/ui/badge';
import { ItemTitle } from '@/components/ui/item';
import { MasterItem } from '@/components/master/MasterItem';
import { PlanBannerThumb } from '@/components/master/PlanBannerThumb';
import type { SubscriptionPlanWithUsage } from '@/services/api';
import { formatAmountWithCode } from '@/utils/formatPrice';

interface Props {
  plan: SubscriptionPlanWithUsage;
  authorName: string;
  /** 行を押したとき（編集ダイアログを開く）。参照が安定していれば memo が効く（`openEdit` をそのまま渡してよい） */
  onOpen: (plan: SubscriptionPlanWithUsage) => void;
}

/**
 * サブスクプラン一覧の 1 行。
 *
 * **行の高さは画像の有無・幅に関係なく一定**（将来の仮想スクロール化で高さが揺れないように）。
 * 本文は 3 行（プラン名 20px / Tier 16px / 作者名・バッジ・件数 20px）+ 行間 gap-1 の 4px × 2 = 64px 固定（h-16）で、
 * Item の p-4（32px）と枠線（2px）を足して 98px（見込み高さ contain-intrinsic-size は中身の 64px で書く）。細い行でも作者名・バッジ・件数が押し合わないよう
 * 情報を 3 行に分け、はみ出すのはプラン名と作者名だけ（バッジと件数は縮めない）。
 * 行（`MasterItem` の button）自身を `@container` にして、枠の大きさを行の幅で切り替える（→ PlanBannerThumb）。
 * 行そのものが 1 つのボタンで、押すと編集ダイアログが開く（廃止・削除はダイアログの中）。
 */
function SubscriptionPlanRowInner({ plan, authorName, onOpen }: Props) {
  return (
    <MasterItem
      onOpen={() => onOpen(plan)}
      leading={<PlanBannerThumb plan={plan} />}
      className='@container [contain-intrinsic-size:auto_64px]'
      contentClassName='h-16 min-w-0 justify-center'
    >
      <ItemTitle className='h-5 max-w-full min-w-0 leading-5'>
        <span className='truncate'>{plan.name}</span>
      </ItemTitle>
      <div className='truncate text-xs leading-4 text-muted-foreground'>
        Tier {plan.tier}
        {plan.fee != null && plan.currency
          ? ` · 月額 ${formatAmountWithCode(plan.fee, plan.currency)}`
          : ''}
      </div>
      {/* Badge 既定の高さ（22px）は 20px の行に収まらないので h-5 py-0 にする */}
      <div className='flex h-5 min-w-0 items-center gap-2 text-sm leading-5 text-muted-foreground'>
        <span className='truncate'>{authorName}</span>
        {plan.archivedAt ? (
          <Badge variant='secondary' className='h-5 py-0 font-normal'>
            廃止済み
          </Badge>
        ) : (
          <Badge variant='outline' className='h-5 py-0 font-normal'>
            有効
          </Badge>
        )}
        <span className='shrink-0'>{plan.usageCount}件</span>
      </div>
    </MasterItem>
  );
}

export const SubscriptionPlanRow = memo(SubscriptionPlanRowInner);
