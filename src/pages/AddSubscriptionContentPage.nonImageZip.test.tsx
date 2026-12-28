import { render } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ReactNode } from 'react';
import AddSubscriptionContentPage from './AddSubscriptionContentPage';
import { NON_IMAGE_ZIP_GUIDE } from '../utils/nonImageZipGuide';

// 配線だけを見る: 子へ渡る form の setContentTypeId が案内つきラッパーになっていること
const mockSetError = vi.fn();
const mockSetContentTypeId = vi.fn();
let capturedMainFormSetContentTypeId: (id: string) => void = () => {};
let capturedShellErrorAction: { label: string } | undefined;
let mockError: string | null = null;

vi.mock('../hooks/useAddSubscriptionForm', () => ({
  useAddSubscriptionForm: () => ({
    masterData: {
      contentTypes: [],
      maturityRatings: [],
      platforms: [],
      creatorTypes: [],
      tagCategories: [],
      archiveTypeAssignments: []
    },
    contentTypeId: '',
    setContentTypeId: mockSetContentTypeId,
    error: mockError,
    setError: mockSetError,
    title: '',
    setTitle: vi.fn(),
    authorName: '',
    planName: '',
    score: null,
    maturityRatingId: '',
    platformId: '',
    creators: [],
    tags: []
  })
}));
vi.mock('../hooks/useFileSlots', () => ({
  useFileSlots: () => ({
    fileSlots: [{ id: 'main', type: 'main', files: [] }],
    mainSlotZipHasNonImages: true,
    rejectedDrop: null,
    clearRejectedDrop: vi.fn(),
    handleFileDrop: vi.fn()
  })
}));
vi.mock('../hooks/useContentTypeAutoSelect', () => ({
  useContentTypeAutoSelect: () => ({ compatibleContentTypes: [] })
}));
vi.mock('../hooks/useAddSubscriptionPage', () => ({
  useAddSubscriptionPage: () => ({ priceInputs: [], setPriceInputs: vi.fn() })
}));
vi.mock('../components/add-content/useAddContentHandlers', () => ({
  useAddContentHandlers: () => ({})
}));
vi.mock('../hooks/useAddFormCarryoverRestore', () => ({ useAddFormCarryoverRestore: () => {} }));
vi.mock('../components/add-subscription/MainSubscriptionForm', () => ({
  MainSubscriptionForm: ({ form }: { form: { setContentTypeId: (id: string) => void } }) => {
    capturedMainFormSetContentTypeId = form.setContentTypeId;
    return null;
  }
}));
vi.mock('../components/add-content/AddContentShell', () => ({
  AddContentShell: ({
    form,
    mainFormSlot
  }: {
    form: { errorAction?: { label: string } };
    mainFormSlot: (a: { carryoverSlot: ReactNode }) => ReactNode;
  }) => {
    capturedShellErrorAction = form.errorAction;
    return <div>{mainFormSlot({ carryoverSlot: null })}</div>;
  }
}));

describe('AddSubscriptionContentPage - 画像以外入りの zip の案内', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockError = null;
    capturedShellErrorAction = undefined;
  });

  it('主スロットに画像以外入りの zip がある状態で manga を選ぶと案内が出て、選択は通る', () => {
    render(<AddSubscriptionContentPage />);
    capturedMainFormSetContentTypeId('manga');
    expect(mockSetError).toHaveBeenCalledWith(NON_IMAGE_ZIP_GUIDE);
    expect(mockSetContentTypeId).toHaveBeenCalledWith('manga');
  });

  it('案内が出ている間だけ Shell へ「その他ファイルにする」操作が渡る', () => {
    render(<AddSubscriptionContentPage />);
    expect(capturedShellErrorAction).toBeUndefined();
    mockError = NON_IMAGE_ZIP_GUIDE;
    render(<AddSubscriptionContentPage />);
    expect(capturedShellErrorAction?.label).toBe('その他ファイルにする');
  });
});
