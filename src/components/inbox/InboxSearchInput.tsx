import { useEffect, useState, useEffectEvent } from 'react';
import { SearchInput } from '../common/SearchInput';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { cn } from '@/lib/utils';

interface Props {
  /** 確定済みの検索語（filters.q）。外部からの変更（リセット等）はここへ流れてくる */
  q: string;
  /** 200ms のデバウンス後、q と異なる値になった時だけ呼ぶ */
  onCommit: (q: string) => void;
  placeholder: string;
  className?: string;
}

const SEARCH_DEBOUNCE_MS = 200;

/** 取り込み系一覧の名前・題名の検索欄。入力は即座にローカルへ反映し、確定値だけを親へ渡す */
export function InboxSearchInput({ q, onCommit, placeholder, className }: Props) {
  // 親からの外部変更はレンダー中の setState で同期し直す
  // （useInfiniteContents.ts と同じ作法。useDebouncedValue 自身が effect で setState するため、
  // ここを effect にすると2段のカスケードになり react-hooks/set-state-in-effect に弾かれる）
  const [prevQ, setPrevQ] = useState(q);
  const [searchText, setSearchText] = useState(q);
  if (q !== prevQ) {
    setPrevQ(q);
    setSearchText(q);
  }
  const debouncedText = useDebouncedValue(searchText, SEARCH_DEBOUNCE_MS);

  const commitSearch = useEffectEvent((next: string) => {
    if (next !== q) onCommit(next);
  });
  useEffect(() => {
    commitSearch(debouncedText);
  }, [debouncedText]);

  return (
    <SearchInput
      value={searchText}
      onChange={setSearchText}
      placeholder={placeholder}
      className={cn('max-w-none', className)}
    />
  );
}
