import { MousePointerClick } from 'lucide-react';
import { CollectedDetailHead, type CollectedHeadActions } from './CollectedDetailHead';
import { CollectedArticleTab } from './CollectedArticleTab';
import { CollectedDetailTabs } from './CollectedDetailTabs';
import { CollectedDetailSections, type CandidatesApi } from './CollectedDetailSections';
import type { useCollectedFileSets } from '../../../hooks/inbox/useCollectedFileSets';
import type { CollectedItem, CollectedResolved } from '../../../services/api/inboxApi';

interface Props {
  item: CollectedItem | null;
  resolved: CollectedResolved | null;
  /** resolved（`useCollectedDetail`）の取得失敗。ErrorBanner ではなく購入の位置に文言だけ出す */
  resolvedError: string | null;
  /** `useCollectedCandidates` の返り値のうち表示と却下（どれも違う）に要る部分だけ */
  candidates: CandidatesApi;
  /** 採録のプラットフォームの種別（基本欄の呼び名を決める）。呼び出し側（InboxPage）が collectedDestinationKind で引く（購入付きなら購入） */
  platformType: string | null;
  /** 作品ファイルの詳細と操作（`useCollectedFileSets` の返り値。呼び出し側が選択中の採録で呼ぶ） */
  fileSets: ReturnType<typeof useCollectedFileSets>;
  /** 見出しの操作（`CollectedDetailHead` へそのまま渡す。SP は onDelete=null） */
  actions: CollectedHeadActions;
  onAdopt: (contentId: number) => void;
}

const PANEL_CLASS =
  'flex flex-col gap-6 lg:rounded-xl lg:border lg:border-border lg:bg-card lg:p-6';

/**
 * 採録一覧の右パネル。見出し → 詳細の節（`CollectedDetailSections`）を並べるだけの合成部品
 */
export function CollectedDetailPanel({
  item,
  resolved,
  resolvedError,
  candidates,
  platformType,
  fileSets,
  actions,
  onAdopt
}: Props) {
  if (item === null) {
    return (
      <div className={`${PANEL_CLASS} items-center text-center`}>
        <MousePointerClick className='size-7 text-muted-foreground' strokeWidth={1.5} />
        <p className='text-sm font-medium'>採録を選ぶと詳細が出ます</p>
        <p className='text-sm text-muted-foreground'>↑↓ でも移れます</p>
      </div>
    );
  }

  const sections = (
    <CollectedDetailSections
      item={item}
      resolved={resolved}
      resolvedError={resolvedError}
      candidates={candidates}
      platformType={platformType}
      fileSets={fileSets}
      onAdopt={onAdopt}
    />
  );

  return (
    <div className={PANEL_CLASS}>
      <CollectedDetailHead item={item} actions={actions} />
      {item.articleBodyLength !== null ? (
        <CollectedDetailTabs
          key={item.id}
          articleLength={item.articleBodyLength}
          detail={sections}
          article={
            <CollectedArticleTab item={item} resolved={resolved} resolvedError={resolvedError} />
          }
        />
      ) : (
        sections
      )}
    </div>
  );
}
