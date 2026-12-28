import { ExpandableText } from '../../common/ExpandableText';
import { buildCollectedFacts } from '../../../utils/collected/collectedFacts';
import { CollectedCandidateSection } from './CollectedCandidateSection';
import { CollectedFactList } from './CollectedFactList';
import { CollectedFilesSection } from './CollectedFilesSection';
import type { useCollectedCandidates } from '../../../hooks/inbox/useCollectedCandidates';
import type { useCollectedFileSets } from '../../../hooks/inbox/useCollectedFileSets';
import type { CollectedItem, CollectedResolved } from '../../../services/api/inboxApi';

export type CandidatesApi = Pick<
  ReturnType<typeof useCollectedCandidates>,
  'candidates' | 'isLoading' | 'dismissed' | 'dismiss'
>;

interface Props {
  item: CollectedItem;
  resolved: CollectedResolved | null;
  /** resolved（`useCollectedDetail`）の取得失敗。ErrorBanner ではなく購入の位置に文言だけ出す */
  resolvedError: string | null;
  candidates: CandidatesApi;
  platformType: string | null;
  fileSets: ReturnType<typeof useCollectedFileSets>;
  onAdopt: (contentId: number) => void;
}

/** pill の共通形（design_system 7.3。CollectedStatusBadge.tsx と同じ値） */
const PILL =
  'inline-flex h-5.5 items-center whitespace-nowrap rounded-full bg-muted px-2 text-[11px] font-medium text-muted-foreground';

function EyebrowSection({ heading, children }: { heading: string; children: React.ReactNode }) {
  return (
    <section className='flex flex-col gap-2'>
      <h3 className='text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase'>
        {heading}
      </h3>
      {children}
    </section>
  );
}

/** 右パネルの詳細の節（似た作品 → 基本 → 作品ファイル → 購入 → クレジット → タグ → 説明文 → サイト固有 → フッター） */
export function CollectedDetailSections({
  item,
  resolved,
  resolvedError,
  candidates,
  platformType,
  fileSets,
  onAdopt
}: Props) {
  const facts = buildCollectedFacts(item, resolved, platformType);

  return (
    <>
      {!candidates.dismissed && (
        <CollectedCandidateSection
          candidates={candidates.candidates}
          isLoading={candidates.isLoading}
          onAdopt={onAdopt}
          onDismiss={candidates.dismiss}
        />
      )}
      <CollectedFactList heading='基本' rows={facts.basic} />
      <CollectedFilesSection
        collectedId={item.id}
        contentTitle={item.linkedContent?.title ?? null}
        groups={fileSets.groups}
        error={fileSets.error}
        busy={fileSets.busy}
        opError={fileSets.opError}
        deleteComplete={fileSets.deleteComplete}
        discardPending={fileSets.discardPending}
      />
      {/* resolved（金額つき）が届く前は段ごと出さない。骨格が先に描かれているので空白で足りる */}
      {(resolvedError !== null || facts.purchase !== null) && (
        <EyebrowSection heading='購入'>
          {resolvedError !== null ? (
            <p className='text-xs text-destructive'>{resolvedError}</p>
          ) : facts.purchase === 'none' ? (
            <p className='text-xs text-muted-foreground'>買った事実はまだ届いていません</p>
          ) : facts.purchase !== null ? (
            <div className='flex items-center gap-2'>
              <p className='text-sm tabular-nums'>
                {facts.purchase.purchasedAt} · {facts.purchase.amount}
              </p>
              <span className={PILL}>{facts.purchase.linked ? '取り込み済み' : '未取り込み'}</span>
            </div>
          ) : null}
        </EyebrowSection>
      )}
      {facts.credits.length > 0 && (
        <EyebrowSection heading='クレジット'>
          <div className='flex flex-col gap-1'>
            {facts.credits.map((credit, i) => (
              <div key={i} className='flex items-baseline gap-2'>
                <span className='text-sm'>{credit.name}</span>
                <span className='text-[11px] font-medium text-muted-foreground'>{credit.role}</span>
              </div>
            ))}
          </div>
        </EyebrowSection>
      )}
      {facts.tags.length > 0 && (
        <EyebrowSection heading='タグ'>
          <div className='flex flex-wrap gap-1'>
            {facts.tags.map((tag) => (
              <span key={tag} className={PILL}>
                {tag}
              </span>
            ))}
          </div>
        </EyebrowSection>
      )}
      {item.payload.description && (
        <EyebrowSection heading='説明文'>
          {/* key=item.id: 採録を切り替えたら畳んだ状態に戻す */}
          <ExpandableText key={item.id} text={item.payload.description} />
        </EyebrowSection>
      )}
      <CollectedFactList heading='サイト固有の項目' rows={facts.extras} />
      <p className='text-[11px] font-medium tabular-nums text-muted-foreground'>{facts.footer}</p>
    </>
  );
}
