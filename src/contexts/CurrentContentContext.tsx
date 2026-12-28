// Context 定義と hook のみ（Provider は CurrentContentProvider.tsx。react-refresh 対応で分離）
import { createContext, useContext } from 'react';

export interface CurrentContentState {
  id: number;
  title: string;
}

export interface CurrentContentContextValue {
  currentContent: CurrentContentState | null;
  setCurrentContent: (v: CurrentContentState | null) => void;
}

export const CurrentContentContext = createContext<CurrentContentContextValue>({
  currentContent: null,
  setCurrentContent: () => {}
});

export function useCurrentContent() {
  return useContext(CurrentContentContext);
}
