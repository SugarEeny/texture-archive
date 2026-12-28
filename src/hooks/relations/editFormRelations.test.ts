import { describe, it, expect, vi } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { useEditPurchaseForm } from '../useEditPurchaseForm';
import { useEditSubscriptionForm } from '../useEditSubscriptionForm';
import { useEditSocialMediaForm } from '../useEditSocialMediaForm';
import { buildEditContentBody } from '../pageBase/buildEditContentBody';
import { withRelationDiff } from './relationDraftDiff';
import { computeContentDiff, type ContentDiffInput } from '../useContentDiff';
import { externalDto, ownedDto } from './relationDraftFixtures';

vi.mock('../useContentDetail', () => ({
  useContentDetail: () => ({ content: CONTENT, isLoading: false, error: null })
}));
vi.mock('../../contexts/useMasterData', () => ({
  useMasterData: () => ({
    isLoaded: true,
    refresh: vi.fn(),
    platforms: [],
    creatorTypes: [],
    contentTypes: [],
    maturityRatings: []
  })
}));
vi.mock('../../services/api', () => ({
  api: {
    getTagCategories: vi.fn().mockResolvedValue([]),
    getAllTags: vi.fn().mockResolvedValue([])
  }
}));

// 参照が毎回変わると初期化の effect が回り続けるので、固定の 1 つを返す
const CONTENT = vi.hoisted(() => ({
  id: 1,
  title: '題名',
  score: null,
  contentTypeId: 'novel',
  publisherName: '',
  publisherId: null,
  authorName: '作者',
  authorId: 1,
  seriesTitle: '',
  volNumber: null,
  platformName: '',
  creatorList: [],
  tags: [],
  relations: [] as unknown[]
}));
CONTENT.relations = [ownedDto, externalDto];

const FORMS = [
  ['購入', useEditPurchaseForm],
  ['定額支援', useEditSubscriptionForm],
  ['SNS', useEditSocialMediaForm]
] as const;

const body = (form: Parameters<typeof buildEditContentBody>[0]['form']) =>
  buildEditContentBody({ form, slots: { existingSlots: [] }, extraSection: {} });

describe.each(FORMS)('%sの編集フォームの関連付け', (_label, useForm) => {
  it('保存済みを初期値にし、変えたぶんだけを relationChanges で送る', async () => {
    const { result } = renderHook(() => useForm(1));
    await waitFor(() => expect(result.current.relations.items).toHaveLength(2));
    expect(body(result.current)).not.toHaveProperty('relationChanges');
    act(() => result.current.relations.remove(result.current.relations.items[0]!.key));
    expect(body(result.current).relationChanges).toEqual({ remove: [1] });
  });

  it('関連付けだけの変更でも、更新できて確認に出る', async () => {
    const { result } = renderHook(() => useForm(1));
    await waitFor(() => expect(result.current.relations.items).toHaveLength(2));
    const values = {
      title: '',
      contentTypeId: '',
      maturityRatingId: '',
      platformId: '' as const,
      releaseDate: '',
      score: null,
      volNumber: '',
      externalId: '',
      url: '',
      description: '',
      publisherName: '',
      seriesName: '',
      tags: [],
      creators: []
    };
    const base = computeContentDiff({
      initialValues: values,
      currentValues: values,
      variantsToDelete: [],
      newVariantsCount: 0,
      fieldLabels: {} as ContentDiffInput['fieldLabels']
    });
    expect(withRelationDiff(base, result.current.relations).hasAnyChanges).toBe(false);
    act(() => result.current.relations.remove(result.current.relations.items[1]!.key));
    const diff = withRelationDiff(base, result.current.relations);
    expect(diff.hasAnyChanges).toBe(true);
    expect(diff.relationRows).toEqual([{ kind: 'removed', text: '続き「第二話」' }]);
  });
});
