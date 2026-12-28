import { Search } from 'lucide-react';
import { Button } from '../ui/button';
import { splitByMatch, type SettingsSearchResult } from './settingsSearch';

interface Props {
  query: string;
  results: SettingsSearchResult[];
  onSelect: (result: SettingsSearchResult) => void;
  onClear: () => void;
}

/** 設定の検索結果。項目名（一致した部分を強調）と、その場所 */
export function SettingsSearchResults({ query, results, onSelect, onClear }: Props) {
  if (results.length === 0) {
    return (
      <div role='status' className='flex flex-col items-center gap-2 px-4 py-6 text-center'>
        <Search className='size-7 text-muted-foreground' aria-hidden />
        <p className='text-sm font-semibold wrap-anywhere'>「{query}」に一致する設定はありません</p>
        <p className='text-xs text-muted-foreground'>別の言葉で探すか、検索をクリアしてください</p>
        <Button type='button' variant='outline' onClick={onClear}>
          検索をクリア
        </Button>
      </div>
    );
  }
  return (
    <div className='px-2 pb-2 max-md:pt-2'>
      <p role='status' className='px-3 py-1 text-xs text-muted-foreground'>
        {results.length} 件
      </p>
      <ul className='space-y-1'>
        {results.map((result) => (
          <li key={`${result.entryId}/${result.label}`}>
            <button
              type='button'
              onClick={() => onSelect(result)}
              className='w-full rounded-xl px-3 py-2 text-left transition-colors hover:bg-accent'
            >
              <span className='block text-sm font-semibold'>
                {splitByMatch(result.label, query).map((s, i) =>
                  s.match ? (
                    <mark key={i} className='rounded-sm bg-primary-soft text-foreground'>
                      {s.text}
                    </mark>
                  ) : (
                    s.text
                  )
                )}
              </span>
              <span className='block text-xs text-muted-foreground'>
                {/* 「›」で折り返し、語の途中では切らない */}
                {result.path.map((name, i) => (
                  <span key={name} className='inline-block'>
                    {i > 0 && <span className='mx-1'>›</span>}
                    {name}
                  </span>
                ))}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
