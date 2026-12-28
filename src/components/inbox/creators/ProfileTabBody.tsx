import type { useProfileTab } from '../../../hooks/inbox/creators/useProfileTab';
import type { CreatorInboxItem } from '../../../services/api/inboxCreatorsApi';
import { plansPending } from '../../../utils/creators/creatorInboxFilter';
import { describeConfirmBand } from '../../../utils/creators/profileView';
import { ProfileComparisonTable } from './ProfileComparisonTable';
import { ProfileConfirmBar } from './ProfileConfirmBar';

interface Props {
  item: CreatorInboxItem;
  tab: ReturnType<typeof useProfileTab>;
  /** 選んでいるマスタのクリエイターの表示名。未選択は null */
  creatorName: string | null;
  /** pc = 確定の帯は詳細の下のカード / sp = 下端に固定 */
  variant?: 'pc' | 'sp';
}

/**
 * プロフィールタブの中身（表示だけ。状態は `useCreatorDetail` の `useProfileTab`）。
 * 届いたプロフィールとマスタの比較表 → 確定の帯。プロフィールが届いていない人は空の注記と、
 * 対応づけ + プランの登録だけの帯（確定は同じ口）。
 */
export function ProfileTabBody({ item, tab, creatorName, variant = 'pc' }: Props) {
  const rows = tab.detail?.rows ?? null;
  const hasProfile = item.profile !== null;
  // 比較表が届くまで（または失敗）は、反映の中身が決まらないので帯を出さない
  const bandReady = !hasProfile || rows !== null;
  const text = bandReady ? describeConfirmBand(rows, creatorName, plansPending(item)) : '';

  return (
    <div className='flex min-w-0 flex-col gap-4'>
      {!hasProfile && (
        <p className='text-sm text-muted-foreground'>プロフィールはまだ届いていません</p>
      )}
      {hasProfile && tab.isLoading && <p className='text-sm text-muted-foreground'>読み込み中…</p>}
      {tab.detailError !== null && <p className='text-sm text-destructive'>{tab.detailError}</p>}
      {tab.detail !== null && <ProfileComparisonTable detail={tab.detail} variant={variant} />}

      {tab.message !== null && (
        <p role='status' className='text-xs text-muted-foreground'>
          {tab.message}
        </p>
      )}
      {tab.error !== null && (
        <p role='alert' className='text-xs text-destructive'>
          {tab.error}
        </p>
      )}

      <ProfileConfirmBar
        text={text}
        canConfirm={creatorName !== null}
        isConfirming={tab.isConfirming}
        onConfirm={tab.confirm}
        variant={variant === 'sp' ? 'fixed' : 'inline'}
      />
    </div>
  );
}
