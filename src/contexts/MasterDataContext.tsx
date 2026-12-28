import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../services/api';
import type { MasterData } from '../services/api';
import { MasterDataContext, MasterDataContextValue } from './MasterContext';
import { logger } from '../utils/logger';

type MasterDataState = Omit<MasterDataContextValue, 'refresh'>;

const defaultState: MasterDataState = {
  contentTypes: [],
  archiveTypes: [],
  archiveTypeAssignments: [],
  maturityRatings: [],
  creatorTypes: [],
  platforms: [],
  creatorsWithId: [],
  isLoaded: false
};

export const MasterDataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [data, setData] = useState<MasterDataState>(defaultState);

  const refresh = useCallback(async () => {
    try {
      const result: MasterData = await api.getMasterData();
      setData({ ...result, isLoaded: true });
    } catch (err) {
      logger.error('MasterDataProvider', 'Failed to load master data', err);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 初回マスタデータ取得
    refresh();
  }, [refresh]);

  const value = useMemo<MasterDataContextValue>(() => ({ ...data, refresh }), [data, refresh]);

  return <MasterDataContext.Provider value={value}>{children}</MasterDataContext.Provider>;
};
