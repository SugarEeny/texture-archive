import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { useAddPurchaseForm } from '../useAddPurchaseForm';
import { useAddSubscriptionForm } from '../useAddSubscriptionForm';
import { useAddSocialMediaForm } from '../useAddSocialMediaForm';
import { useAddFormCarryoverRestore } from '../useAddFormCarryoverRestore';
import { useAddFormDirty } from '../useAddFormDirty';
import { submitContent } from '../addForm/submitContent';
import { AddFormCarryoverContext } from '../../contexts/AddFormCarryoverContext';
import { newRelationDraft } from './relationDrafts';
import { work } from './relationDraftFixtures';
import type { RelationValue } from '../../types/contentRelation';

vi.mock('../addForm/submitContent', () => ({ submitContent: vi.fn() }));
vi.mock('../useUploadQueue', () => ({ useUploadQueue: () => ({ enqueueUpload: vi.fn() }) }));
vi.mock('../../contexts/useMasterData', () => ({
  useMasterData: () => ({ isLoaded: false, refresh: vi.fn() })
}));
vi.mock('../../services/api', () => ({
  api: {
    getTagCategories: vi.fn().mockResolvedValue([]),
    getAllTags: vi.fn().mockResolvedValue([])
  }
}));

const value: RelationValue = { role: 'sequel', note: null, work: work(5, '続編'), external: null };
const slots = [
  {
    id: 'main',
    type: 'main' as const,
    files: [new File(['x'], 'a.zip')],
    label: '',
    contentTypeId: ''
  }
];

const HOOKS = [
  ['購入', useAddPurchaseForm],
  ['定額支援', useAddSubscriptionForm],
  ['SNS', useAddSocialMediaForm]
] as const;

beforeEach(() => {
  vi.mocked(submitContent).mockReset().mockResolvedValue({ success: true, id: 1 });
});

describe.each(HOOKS)('%sの追加フォームの関連付け', (_label, useForm) => {
  async function submit(withRelation: boolean) {
    const { result } = renderHook(() => useForm());
    act(() => {
      result.current.setTitle('題名');
      result.current.setContentTypeId('novel');
      if ('setAuthorName' in result.current) result.current.setAuthorName('作者');
      else result.current.setPublisherName('サークル');
      if (withRelation) result.current.relations.add(value);
    });
    await act(() => result.current.handleSubmit(slots));
    return { result, body: vi.mocked(submitContent).mock.calls[0]![0].body };
  }

  it('作成の本文に relations を載せる', async () => {
    const { body } = await submit(true);
    expect(body.relations).toEqual([{ role: 'sequel', note: null, partnerContentId: 5 }]);
  });

  it('0 件なら省く', async () => {
    const { body } = await submit(false);
    expect(body).not.toHaveProperty('relations');
  });

  it('resetForm で下書きも消える', async () => {
    const { result } = await submit(true);
    act(() => result.current.resetForm());
    expect(result.current.relations.items).toEqual([]);
  });
});

describe('関連付けの未保存と持ち越し', () => {
  const form = {
    title: '',
    score: null,
    contentTypeId: '',
    maturityRatingId: '',
    platformId: '' as const,
    releaseDate: '',
    description: '',
    creators: [],
    tags: []
  };

  it('関連付けだけでも未保存になる', () => {
    const files = { fileSlots: [] };
    const empty = renderHook(() =>
      useAddFormDirty({ form: { ...form, relations: { items: [] } }, files })
    );
    expect(empty.result.current).toBe(false);
    const filled = renderHook(() =>
      useAddFormDirty({ form: { ...form, relations: { items: [newRelationDraft(value)] } }, files })
    );
    expect(filled.result.current).toBe(true);
  });

  it('持ち越した下書きを戻す', () => {
    const drafts = [newRelationDraft(value)];
    const restore = vi.fn();
    const context = {
      setPending: vi.fn(),
      consume: () => ({ ...form, fileSlots: [], relations: drafts }),
      peekArticleDrafts: () => null,
      clearArticleDrafts: vi.fn()
    };
    const setters = {
      setTitle: vi.fn(),
      setScore: vi.fn(),
      setContentTypeId: vi.fn(),
      setMaturityRatingId: vi.fn(),
      setPlatformId: vi.fn(),
      setReleaseDate: vi.fn(),
      setDescription: vi.fn(),
      setCreators: vi.fn(),
      setTags: vi.fn(),
      relations: { restore }
    };
    renderHook(() => useAddFormCarryoverRestore(setters, { setFileSlots: vi.fn() }), {
      wrapper: ({ children }: { children: ReactNode }) =>
        createElement(AddFormCarryoverContext.Provider, { value: context }, children)
    });
    expect(restore).toHaveBeenCalledWith(drafts);
  });
});
