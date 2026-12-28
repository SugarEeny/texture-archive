import { createContext } from 'react';
export type { MasterData } from '../services/api';
import type { MasterData } from '../services/api';

export interface MasterDataContextValue extends MasterData {
  isLoaded: boolean;
  refresh: () => Promise<void>;
}

export const MasterDataContext = createContext<MasterDataContextValue>({
  contentTypes: [],
  archiveTypes: [],
  archiveTypeAssignments: [],
  maturityRatings: [],
  creatorTypes: [],
  platforms: [],
  creatorsWithId: [],
  isLoaded: false,
  refresh: async () => {}
});
