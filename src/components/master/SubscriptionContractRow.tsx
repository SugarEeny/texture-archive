import { memo } from 'react';
import { Badge } from '@/components/ui/badge';
import { ItemTitle, ItemDescription } from '@/components/ui/item';
import { MasterItem } from '@/components/master/MasterItem';
import {
  CYCLE_LABELS,
  formatContractPeriod,
  contractStatus
} from '@/utils/subscriptionContractDisplay';
import { formatPriceWithCurrency } from '@/utils/formatPrice';
import type { SubscriptionContract } from '@/services/api';

interface Props {
  contract: SubscriptionContract;
  /** 行を押したとき（編集ダイアログを開く）。memo が効くよう、参照不変の関数をそのまま渡す */
  onOpen: (contract: SubscriptionContract) => void;
}

const STATUS_LABELS = { active: '継続中', ended: '終了' } as const;

function SubscriptionContractRowInner({ contract, onOpen }: Props) {
  const status = contractStatus(contract);
  const statusLabel = status ? STATUS_LABELS[status] : null;

  return (
    <MasterItem onOpen={() => onOpen(contract)}>
      <ItemTitle>
        {/* 表示名はサーバーが組み立て済み（プランは「作者名 / プラン名」） */}
        {contract.targetName}
        {contract.planArchived && (
          <Badge variant='secondary' className='ml-2 font-normal'>
            廃止プラン
          </Badge>
        )}
        <span className='font-normal text-muted-foreground'>
          {' - '}
          {formatPriceWithCurrency(contract.amount, contract.currency) ?? '金額未設定'}
        </span>
      </ItemTitle>
      <ItemDescription>
        {CYCLE_LABELS[contract.cycle]}
        {'　'}
        {formatContractPeriod(contract)}
        {statusLabel && (
          <>
            {'　'}
            <Badge variant={status === 'active' ? 'outline' : 'secondary'} className='font-normal'>
              {statusLabel}
            </Badge>
          </>
        )}
        {contract.source === 'inbox' && (
          <>
            {'　'}
            {/* 決済履歴から取り込んだ契約の印。状態タグと同じ形で、手入力の契約には付けない */}
            <Badge variant='secondary' className='font-normal'>
              決済から
            </Badge>
          </>
        )}
        {contract.note && (
          <>
            {'　'}
            {contract.note}
          </>
        )}
      </ItemDescription>
    </MasterItem>
  );
}

export const SubscriptionContractRow = memo(SubscriptionContractRowInner);
