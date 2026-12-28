import type { ComponentProps } from 'react';
import type { ContentKind } from '../../../server/routes/contents/kindChangeTypes';
import type { ContentType } from '../../services/api';
import { KIND_AUTHOR_REQUIRED_MESSAGE } from '../../utils/contentKindChange';
import { PURCHASE_OWNER_REQUIRED_MESSAGE } from '../../utils/purchaseOwner';
import { PurchaseOwnerField } from '../add-purchase/PurchaseOwnerField';
import { SubscriptionAuthorField } from '../add-subscription/SubscriptionAuthorField';

type OwnerProps = ComponentProps<typeof PurchaseOwnerField>['owner'];

interface Props {
  /** 変える先（購入は持ち主、サブスク / SNS は作者） */
  to: ContentKind;
  owner: OwnerProps;
  author: {
    name: string;
    id: number | null;
    setName: (v: string) => void;
    select: (p: { id: number; name: string }) => void;
  };
  contentTypeId: string;
  contentTypes: readonly ContentType[];
  /** フォーム全体のエラー。持ち主 / 作者に関する文言のときだけここに出す */
  error: string | null;
  carryNote: string | null;
  publisherNote: string | null;
}

/**
 * 持ち主（購入: サークル / 作者）または作者（サブスク / SNS）の欄。
 * 一覧から選ぶモーダルはダイアログの上へ重ねる（pickerLayer='stacked'）
 */
export function KindOwnerFields({
  to,
  owner,
  author,
  contentTypeId,
  contentTypes,
  error,
  carryNote,
  publisherNote
}: Props) {
  const isPurchase = to === 'purchase';
  const ownerError = error === PURCHASE_OWNER_REQUIRED_MESSAGE ? error : undefined;
  const authorError = error === KIND_AUTHOR_REQUIRED_MESSAGE ? error : undefined;
  return (
    <div className='flex flex-col gap-2'>
      {isPurchase ? (
        <PurchaseOwnerField
          owner={owner}
          contentTypeId={contentTypeId}
          contentTypes={contentTypes as ComponentProps<typeof PurchaseOwnerField>['contentTypes']}
          error={ownerError}
          pickerLayer='stacked'
        />
      ) : (
        <SubscriptionAuthorField
          authorName={author.name}
          setAuthorName={author.setName}
          onSelectAuthor={author.select}
          authorError={authorError}
          contentTypeId={contentTypeId}
          contentTypes={contentTypes}
          pickerLayer='stacked'
        />
      )}
      {carryNote && <p className='text-xs font-medium text-muted-foreground'>{carryNote}</p>}
      {publisherNote && (
        <p className='text-xs font-medium text-muted-foreground'>{publisherNote}</p>
      )}
    </div>
  );
}
