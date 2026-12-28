import { useContext } from 'react';
import { MasterDataContext } from './MasterContext';

export const useMasterData = () => useContext(MasterDataContext);
