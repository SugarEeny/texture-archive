import { useState, type ReactNode } from 'react';
import { CurrentContentContext, type CurrentContentState } from './CurrentContentContext';

export function CurrentContentProvider({ children }: { children: ReactNode }) {
  const [currentContent, setCurrentContent] = useState<CurrentContentState | null>(null);
  return (
    <CurrentContentContext.Provider value={{ currentContent, setCurrentContent }}>
      {children}
    </CurrentContentContext.Provider>
  );
}
