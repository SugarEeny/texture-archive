import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api, TagCategory, TagSuggestion } from '../services/api';
import { TagDataContext, TagDataContextValue } from './TagDataContext';
import { logger } from '../utils/logger';

export const TagDataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [allTags, setAllTags] = useState<TagSuggestion[]>([]);
  const [tagCategories, setTagCategories] = useState<TagCategory[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [categories, tags] = await Promise.all([api.getTagCategories(), api.getAllTags()]);
      setTagCategories(categories);
      setAllTags(tags);
      setIsLoaded(true);
    } catch (err) {
      logger.error('TagDataProvider', 'Failed to load tag data', err);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 初回タグデータ取得
    refresh();
  }, [refresh]);

  const addTagLocal = useCallback((tag: TagSuggestion) => {
    setAllTags((prev) => [...prev, tag]);
  }, []);

  const value = useMemo<TagDataContextValue>(
    () => ({ allTags, tagCategories, isLoaded, addTagLocal, refresh }),
    [allTags, tagCategories, isLoaded, addTagLocal, refresh]
  );

  return <TagDataContext.Provider value={value}>{children}</TagDataContext.Provider>;
};
