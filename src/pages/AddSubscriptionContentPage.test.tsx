import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn()
}));

vi.mock('../services/api', () => ({
  api: {
    getMasterData: vi.fn(() => new Promise(() => {})),
    getTagCategories: vi.fn(() => new Promise(() => {})),
    getAllTags: vi.fn(() => new Promise(() => {})),
    getTagSuggestions: vi.fn(() => new Promise(() => {})),
    getSubscriptionPlans: vi.fn(() => new Promise(() => {})),
    createTag: vi.fn(() => new Promise(() => {}))
  }
}));

vi.mock('../hooks/useUploadQueue', () => ({
  useUploadQueue: () => ({
    jobs: [],
    enqueueUpload: vi.fn(),
    retryJob: vi.fn(),
    dismissJob: vi.fn()
  })
}));

vi.mock('../hooks/useContentsCache', () => ({
  invalidateCache: vi.fn()
}));

vi.mock('../hooks/useUnsavedChangesGuard', () => ({
  useUnsavedChangesGuard: () => ({
    isBlocked: false,
    destinationKind: 'other',
    proceed: vi.fn(),
    cancel: vi.fn(),
    proceedWithCarryover: vi.fn()
  })
}));

vi.mock('../contexts/AddFormCarryoverContext', () => ({
  useAddFormCarryover: () => ({
    setPending: vi.fn(),
    consume: vi.fn(() => null),
    peekArticleDrafts: () => null,
    clearArticleDrafts: vi.fn()
  }),
  AddFormCarryoverProvider: ({ children }: { children: React.ReactNode }) => children
}));

vi.mock('../hooks/useAddFormCarryoverRestore', () => ({
  useAddFormCarryoverRestore: () => {}
}));

import AddSubscriptionContentPage from './AddSubscriptionContentPage';

describe('AddSubscriptionContentPage', () => {
  it('ローディング中は「読み込み中...」が表示される', () => {
    render(<AddSubscriptionContentPage />);
    expect(screen.getByText('読み込み中...')).toBeInTheDocument();
  });
});
