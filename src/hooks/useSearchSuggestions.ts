import { useState, useEffect } from 'react';
import { api, SearchSuggestions } from '../services/api';

const EMPTY: SearchSuggestions = { contents: [], publishers: [], creators: [], series: [] };

export function useSearchSuggestions(query: string) {
  const [suggestions, setSuggestions] = useState<SearchSuggestions>(EMPTY);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    // 空クエリのクリアもデバウンスに乗せる。Safari は IME 変換確定時に一瞬 value='' の
    // input を挟むため（直後に確定文字列で再発火）、即座にクリアするとその瞬間だけ
    // 候補が空になりオーバーレイが再マウントして fade-in が再生される
    const timer = setTimeout(async () => {
      if (!query) {
        setSuggestions(EMPTY);
        return;
      }
      setIsLoading(true);
      try {
        const result = await api.getSearchSuggestions(query);
        setSuggestions(result);
      } catch {
        setSuggestions(EMPTY);
      } finally {
        setIsLoading(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [query]);

  return { suggestions, isLoading };
}
