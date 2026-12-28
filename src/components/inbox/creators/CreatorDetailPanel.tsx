import { useCreatorDeletion } from '../../../hooks/inbox/creators/useCreatorDeletion';
import { useCreatorDetail } from '../../../hooks/inbox/creators/useCreatorDetail';
import type { CreatorInboxItem } from '../../../services/api/inboxCreatorsApi';
import { canDeleteCreatorInbox } from '../../../utils/creators/creatorDeletion';
import { receivedDay } from '../../../utils/creators/creatorInboxFilter';
import { DestructiveConfirmDialog } from '../../common/DestructiveConfirmDialog';
import { PayeeCreateDialogsHost } from './PayeeCreateDialogsHost';
import { CreatorDetailHeader } from './CreatorDetailHeader';
import { CreatorDetailTabs } from './CreatorDetailTabs';
import { CreatorMappingField } from './CreatorMappingField';
import { PaymentsTabBody } from './PaymentsTabBody';
import { PlansTabBody } from './PlansTabBody';
import { ProfileTabBody } from './ProfileTabBody';

/** 届いたプラン・プロフィールの削除の配線。渡さなければ削除ボタンを出さない */
export interface CreatorPanelDeletion {
  /** 一覧の取り直し（`useCreatorInbox().refresh`） */
  refresh: () => Promise<void>;
  /** 失敗の通知（画面のエラー帯へ） */
  onError: (message: string) => void;
  /** その人が一覧から消えたとき（選択を外す・SP は一覧へ戻る） */
  onGone: () => void;
}

interface Props {
  item: CreatorInboxItem;
  /** 確定・取り込みが成功したら一覧を取り直す（`useCreatorInbox().reload`） */
  reload: () => void;
  /** 成功したときに呼ぶ（件数の取り直しなど） */
  onConfirmed?: () => void;
  /** 「処理済みも表示」。決済タブの下段に取り込み済みの契約と取り込まない決済を出す */
  showDone?: boolean;
  /** pc = 確定の帯は各タブの下のカード / sp = 下端に固定（名前は上部バーが出すので見出しの名前は省く） */
  variant?: 'pc' | 'sp';
  deletion?: CreatorPanelDeletion;
}

const noRefresh = async () => {};
const noError = () => {};

/**
 * 右ペイン（クリエイターの詳細）。見出し → マスタのクリエイター → プロフィール / プラン / 決済のタブ。
 * 選択は最上部の 1 か所で、3 タブが共有する。状態は `useCreatorDetail` が持つので、
 * **ページは `key={creatorInboxKeyOf(item)}` で作り直す**（切り替えでのリセットに effect が要らない）。
 */
export function CreatorDetailPanel({
  item,
  reload,
  onConfirmed,
  showDone = false,
  variant = 'pc',
  deletion
}: Props) {
  const d = useCreatorDetail({ item, reload, onConfirmed });
  const { selected, tag } = d.creatorView;
  const creatorName = selected?.label ?? null;
  const day = receivedDay(item.lastReceivedAt);
  const meta = `支払先 ID ${item.externalId} ・ ${item.platform}${day ? ` ・ 最終受信 ${day}` : ''}`;
  const { create } = d.payments;
  const del = useCreatorDeletion({
    refresh: deletion?.refresh ?? noRefresh,
    onError: deletion?.onError ?? noError
  });
  const handleConfirmDelete = async () => {
    const result = await del.confirm();
    if (result?.gone) deletion?.onGone();
  };

  return (
    <div className='flex min-w-0 flex-col gap-4'>
      <CreatorDetailHeader
        name={item.name}
        meta={meta}
        images={d.headerImages}
        variant={variant}
        onDelete={deletion && canDeleteCreatorInbox(item) ? () => del.request(item) : undefined}
      />

      <CreatorMappingField
        payeeName={item.name}
        selected={selected}
        tag={tag}
        candidates={item.creatorCandidates}
        creators={d.creators}
        onSelect={d.choose}
        onCreateCreator={d.onCreateCreator}
        disabled={d.busy}
      />
      {create.error !== null && <p className='text-xs text-destructive'>{create.error}</p>}

      <CreatorDetailTabs
        tab={d.tab}
        onTabChange={d.setTab}
        pending={d.pending}
        panels={{
          profile: (
            <ProfileTabBody
              item={item}
              tab={d.profile}
              creatorName={creatorName}
              variant={variant}
            />
          ),
          plans: (
            <PlansTabBody
              item={item}
              tab={d.plans}
              canConfirm={d.selectedCreatorId !== null}
              changed={d.changed}
              variant={variant}
            />
          ),
          payments: (
            <PaymentsTabBody
              empty={item.payments === null}
              tab={d.payments}
              showDone={showDone}
              variant={variant}
            />
          )
        }}
      />

      {(create.creatorDialogOpen || create.planDialog !== null) && (
        <PayeeCreateDialogsHost create={create} />
      )}
      {del.message !== null && (
        <DestructiveConfirmDialog
          open
          {...del.message}
          busy={del.busy}
          onConfirm={handleConfirmDelete}
          onCancel={del.cancel}
        />
      )}
    </div>
  );
}
