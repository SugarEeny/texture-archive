import { useState, useCallback, useEffect, useRef, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { SearchInput } from '@/components/common/SearchInput';
import { SearchSuggestionOverlay } from './SearchSuggestionOverlay';
import { useSearchSuggestions } from '../../hooks/useSearchSuggestions';
import { useOverlayNavigation } from '../../hooks/useOverlayNavigation';
import type { SearchSuggestions } from '../../services/api';

interface ContentsSearchBarProps {
  searchValue: string;
  onSearchChange: (value: string) => void;
  /** 検索欄の右に並べる操作系（統合ドロワーの開閉ボタン） */
  children?: ReactNode;
}

type ContentItem = SearchSuggestions['contents'][number];
type PublisherItem = SearchSuggestions['publishers'][number];
type CreatorItem = SearchSuggestions['creators'][number];
type SeriesItem = SearchSuggestions['series'][number];

export function ContentsSearchBar({
  searchValue,
  onSearchChange,
  children
}: ContentsSearchBarProps) {
  const navigate = useNavigate();
  const searchInputRef = useRef<HTMLDivElement>(null);
  const [inputValue, setInputValue] = useState(searchValue);
  const [isFocused, setIsFocused] = useState(false);

  // URL などの外部変更を反映（バナー閉じ・URL直打ちなど）
  useEffect(() => {
    setInputValue(searchValue);
  }, [searchValue]);

  const { suggestions } = useSearchSuggestions(inputValue);

  // Enter / Escape や候補選択でオーバーレイを閉じたあとも input はフォーカスを保持したままで、
  // focus イベントは二度と発火しない。クリックと入力再開を明示的な再表示の合図として扱う
  const handleReopen = useCallback(() => setIsFocused(true), []);

  const handleInputChange = useCallback((value: string) => {
    setInputValue(value);
    setIsFocused(true);
  }, []);

  const handleClear = useCallback(() => {
    setInputValue('');
    onSearchChange('');
    // 候補のクリアは 300ms のデバウンス待ちになるため、明示的なクリアは表示側を即座に閉じる
    setIsFocused(false);
  }, [onSearchChange]);

  const showOverlay =
    isFocused &&
    (suggestions.contents.length > 0 ||
      suggestions.publishers.length > 0 ||
      suggestions.creators.length > 0 ||
      suggestions.series.length > 0);

  const handleContentClick = useCallback(
    (item: ContentItem) => {
      navigate(`/contents/${item.id}`);
    },
    [navigate]
  );

  const handlePublisherClick = useCallback(
    (item: PublisherItem) => {
      navigate(`/publishers/${item.id}`);
    },
    [navigate]
  );

  const handleCreatorClick = useCallback(
    (item: CreatorItem) => {
      navigate(`/creators/${item.id}`);
    },
    [navigate]
  );

  const handleSeriesClick = useCallback(
    (item: SeriesItem) => {
      navigate(`/series/${item.id}`);
    },
    [navigate]
  );

  const handleClose = useCallback(() => setIsFocused(false), []);

  const handleSubmit = useCallback(() => {
    onSearchChange(inputValue);
    handleClose();
  }, [onSearchChange, inputValue, handleClose]);

  const { activeIndex } = useOverlayNavigation({
    suggestions,
    showOverlay,
    onContentClick: handleContentClick,
    onPublisherClick: handlePublisherClick,
    onCreatorClick: handleCreatorClick,
    onSeriesClick: handleSeriesClick,
    onClose: handleClose
  });

  return (
    <div className='flex w-full min-w-0 items-center gap-2'>
      <div ref={searchInputRef} className='min-w-0 flex-1'>
        <SearchInput
          value={inputValue}
          onChange={handleInputChange}
          onSearch={handleSubmit}
          onClear={handleClear}
          onFocus={handleReopen}
          onClick={handleReopen}
          onBlur={() =>
            setTimeout(() => {
              if (document.hasFocus()) setIsFocused(false);
            }, 150)
          }
        />
      </div>
      {showOverlay && (
        <SearchSuggestionOverlay
          suggestions={suggestions}
          onContentClick={handleContentClick}
          onPublisherClick={handlePublisherClick}
          onCreatorClick={handleCreatorClick}
          onSeriesClick={handleSeriesClick}
          onClose={handleClose}
          activeIndex={activeIndex}
          excludeRef={searchInputRef}
        />
      )}
      {children}
    </div>
  );
}
