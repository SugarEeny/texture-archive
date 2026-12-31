import { useMemo } from 'react';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import { Button } from '@/components/ui/button';
import { useTagData } from '../../../contexts/useTagData';
import { useTagDecision, type TagAction } from '../../../hooks/inbox/tags/useTagDecision';
import { useTagSplit, type TagSplitApi } from '../../../hooks/inbox/tags/useTagSplit';
import { useTagUsage } from '../../../hooks/inbox/tags/useTagInbox';
import type { TagInboxItem } from '../../../services/api/inboxTagsApi';
import { findSimilarTags, type TagMatchIndex } from '../../../utils/tagInbox/similarTags';
import { ModalScrollLayout } from '../../common/ModalScrollLayout';
import { Eyebrow } from '../../folder-import/Eyebrow';
import { FilterSegment } from '../../master/filter/FilterSegment';
import { TagAliasFields, TagRegisterFields } from './TagDecisionFields';
import { TagDecisionHeader } from './TagDecisionHeader';
import { TagSamples } from './TagSamples';
import { TagBulkSplitFields } from './TagBulkSplitFields';
import { TagSplitFields } from './TagSplitFields';

interface Props {
  /** 1 つのタグの詳細か、選択モードで選んだタグ。**1 つのタグを替えるときは `key` で作り直す** */
  items: readonly TagInboxItem[];
  bulk: boolean;
  /** 窓（モーダル）の中身として使う。決定の段を下に残し、余白もこちらが持つ */
  fixedFooter?: boolean;
  matchIndex: TagMatchIndex;
  platformNames: ReadonlyMap<number, string>;
  onDecided: (names: readonly string[]) => void;
  onFailed: (message: string) => void;
}

const ACTIONS: { value: TagAction; label: string }[] = [
  { value: 'register', label: '新しく登録' },
  { value: 'alias', label: '別名にする' },
  { value: 'split', label: '分ける' },
  { value: 'hide', label: '出さない' }
];
const NO_NAMES: readonly string[] = [];

function submitLabel(action: TagAction, targetName: string | undefined, bulkCount: number | null) {
  if (action === 'alias' && targetName === undefined) return 'まとめ先を選んでください';
  if (bulkCount === null) {
    if (action === 'register') return '登録して次へ';
    return action === 'hide' ? '一覧から外して次へ' : `「${targetName}」の別名にして次へ`;
  }
  const head = `${bulkCount.toLocaleString()} 件を`;
  if (action === 'register') return `${head}登録する`;
  return action === 'hide' ? `${head}一覧から外す` : `${head}「${targetName}」の別名にする`;
}

function splitLabel({ request, plan }: TagSplitApi, bulk: boolean) {
  if (request === null) return '分けられません';
  if (bulk) return `${request.splits.length.toLocaleString()} 件を分ける`;
  const { base, inner } = plan.rows[0];
  return `「${base.name}」と「${inner.name}」に分けて次へ`;
}

function EffectNote({
  action,
  workCount,
  bulk
}: {
  action: TagAction;
  workCount: number | null;
  bulk: boolean;
}) {
  if (action === 'hide') {
    return <>作品には付きません。「出さない」の一覧から、いつでも戻せます</>;
  }
  if (workCount === null) return <>作品の数を数えています…</>;
  if (workCount === 0 && action === 'split')
    return <>登録済みの作品には、まだ付くものがありません</>;
  if (workCount === 0) return <>登録済みの作品には、まだこのタグの作品がありません</>;
  return (
    <>
      <b>{workCount.toLocaleString()} 件の作品に付きます</b>（
      {bulk && '重なる作品は 1 回だけ数えます。'}
      今あるタグは消えません）
    </>
  );
}

/** 未登録のタグをどうするかを決める右パネル。SP では全画面・窓の中身 */
export function TagDecisionPanel({
  items,
  bulk,
  fixedFooter = false,
  matchIndex,
  platformNames,
  onDecided,
  onFailed
}: Props) {
  const { allTags, tagCategories } = useTagData();
  const names = useMemo(() => items.map(({ name }) => name), [items]);
  // まとめて選んだときは、先頭のタグに似たものを候補にする（全部を比べると選ぶたびに重い）
  const similar = useMemo(
    () => (names.length === 0 ? [] : findSimilarTags(matchIndex, names[0])),
    [matchIndex, names]
  );
  const usage = useTagUsage(names);
  const split = useTagSplit({ names, bulk, tags: allTags, categories: tagCategories });
  const decision = useTagDecision({
    names,
    similar,
    splitRequest: split.request,
    startWithSplit: !bulk && split.isReady,
    onDecided,
    onFailed
  });
  const { action, target, busy } = decision;
  const isSplit = action === 'split';
  // 分けると、作るタグの名前そのものを採録に持つ作品にも付くので、別に数える
  const splitUsage = useTagUsage(isSplit ? split.affectedNames : NO_NAMES);
  const counted = isSplit ? splitUsage : usage;
  // 1 つのタグなら、一覧と一緒に届いた数でよい。まとめたときと分けるときは、重なりを除いて数え直す
  const workCount = bulk || isSplit ? (counted.data?.workCount ?? null) : items[0].workCount;
  // 付く作品の数を見せないうちに決めさせない
  const canSubmit = decision.canSubmit && (action === 'hide' || workCount !== null);

  const footer = (
    <div className='flex flex-col gap-2'>
      {isSplit && split.problem !== null && (
        <p className='text-xs font-medium text-warning wrap-anywhere'>{split.problem}</p>
      )}
      <p aria-live='polite' className='text-xs font-medium'>
        {(bulk || isSplit) && counted.error !== null && action !== 'hide' ? (
          <span className='text-destructive'>{counted.error}</span>
        ) : (
          (!isSplit || split.request !== null) && (
            <EffectNote action={action} workCount={workCount} bulk={bulk} />
          )
        )}
      </p>
      <Button
        type='button'
        disabled={!canSubmit}
        onClick={() => void decision.submit()}
        className='w-full max-lg:h-11'
      >
        {busy && <BrandSpinner size={16} />}
        <span className='truncate'>
          {isSplit
            ? splitLabel(split, bulk)
            : submitLabel(action, target?.name, bulk ? names.length : null)}
        </span>
      </Button>
    </div>
  );
  const fields = (
    <div className='flex flex-col gap-4'>
      <TagDecisionHeader
        items={items}
        bulk={bulk}
        showNames={action !== 'split'}
        platformNames={platformNames}
      />
      {/* 選び直したら 1 枚目から見せる */}
      <TagSamples key={names.join('\n')} samples={usage.data?.samples ?? null} />
      <div className='flex flex-col gap-2'>
        <Eyebrow>どうするか</Eyebrow>
        <FilterSegment
          label='どうするか'
          options={ACTIONS}
          value={action}
          onChange={(value) => decision.setAction(value as TagAction)}
          fill
        />
      </div>
      {action === 'register' && (
        <TagRegisterFields
          tags={allTags}
          parentTags={decision.parentTags}
          categories={tagCategories}
          categoryId={decision.categoryId}
          onCategoryChange={decision.setCategoryId}
          adult={decision.adult}
          onAdultChange={decision.setAdult}
        />
      )}
      {action === 'alias' && (
        <TagAliasFields
          tags={allTags}
          target={target}
          onTargetChange={decision.setTarget}
          similar={similar}
        />
      )}
      {isSplit &&
        (bulk ? (
          <TagBulkSplitFields split={split} categories={tagCategories} />
        ) : (
          <TagSplitFields split={split} categories={tagCategories} matchIndex={matchIndex} />
        ))}
      {!fixedFooter && footer}
    </div>
  );
  if (!fixedFooter) return fields;
  return (
    <ModalScrollLayout compact footer={footer}>
      {fields}
    </ModalScrollLayout>
  );
}
