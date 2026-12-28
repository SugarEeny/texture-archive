import { useState } from 'react';
import { SearchInput } from '../common/SearchInput';
import { RelationCandidateList, type RelationExclusions } from './RelationCandidateList';
import { useRelationContentSearch } from '../../hooks/relations/useRelationContentSearch';
import { useRelationUrlMatches } from '../../hooks/relations/useRelationUrlMatches';
import type { RelationCandidate } from '../../hooks/relations/relationCandidate';

interface Props {
  selected: RelationCandidate | null;
  exclusions: RelationExclusions;
  onSelect: (candidate: RelationCandidate) => void;
  /** 置き換え元の URL。同じ URL の作品を検索語に関わらず先頭へ出す */
  matchUrl?: string;
}

/** URL の一致 → 検索結果の順に並べる。どちらにも無い選択中の相手は先頭に残す */
function mergeCandidates(
  matches: RelationCandidate[],
  results: RelationCandidate[],
  selected: RelationCandidate | null
): RelationCandidate[] {
  const matchedIds = new Set(matches.map((c) => c.id));
  const list = [...matches, ...results.filter((c) => !matchedIds.has(c.id))];
  if (selected && !list.some((c) => c.id === selected.id)) list.unshift(selected);
  return list;
}

export function RelationLibraryPicker({ selected, exclusions, onSelect, matchUrl }: Props) {
  const [query, setQuery] = useState('');
  const { items, hasFailed } = useRelationContentSearch(query);
  const matches = useRelationUrlMatches(matchUrl ?? '');
  const candidates = mergeCandidates(matches, items ?? [], selected);

  let status: string | null = null;
  if (hasFailed) status = '作品の取得に失敗しました';
  else if (items === null) status = '検索しています…';
  else if (candidates.length === 0) status = '該当する作品がありません';

  return (
    <div className='space-y-2'>
      <SearchInput
        value={query}
        onChange={setQuery}
        onClear={() => setQuery('')}
        placeholder='作品名で検索...'
        className='max-w-none'
      />
      {/* 高さは固定。結果の件数でダイアログが伸び縮みすると、押そうとしたボタンがずれる */}
      <div className='h-52 overflow-y-auto'>
        <RelationCandidateList
          candidates={candidates}
          selectedId={selected?.id ?? null}
          exclusions={exclusions}
          onSelect={onSelect}
        />
        {status && <p className='py-3 text-center text-xs text-muted-foreground'>{status}</p>}
      </div>
    </div>
  );
}
