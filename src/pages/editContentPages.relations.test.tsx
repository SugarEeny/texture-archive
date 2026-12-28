import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { ReactNode } from 'react';
import { toRelationDrafts } from '../hooks/relations/relationDrafts';
import { ownedDto } from '../hooks/relations/relationDraftFixtures';
import type { EditContentShellProps } from '../components/edit-content/EditContentShellTypes';
import EditPurchaseContentPage from './EditPurchaseContentPage';
import EditSubscriptionContentPage from './EditSubscriptionContentPage';
import EditSocialMediaContentPage from './EditSocialMediaContentPage';

// 保存済み 1 件を解除した下書き
const form = {
  content: { id: 1, parentContent: null, variantGroup: [] },
  masterData: { platforms: [], contentTypes: [], maturityRatings: [] },
  relations: { initial: toRelationDrafts([ownedDto]), items: [] },
  initialValues: null,
  title: '',
  contentTypeId: '',
  maturityRatingId: '',
  platformId: '',
  releaseDate: '',
  score: null,
  volNumber: '',
  externalId: '',
  url: '',
  description: '',
  seriesName: '',
  authorName: '',
  authorId: null,
  formErrors: {},
  tags: [],
  creators: [],
  purchaseOwnerKind: 'publisher',
  purchaseOwner: { publisher: { name: '', id: null }, author: { name: '', id: null } }
};
vi.mock('../hooks/useEditPurchaseForm', () => ({ useEditPurchaseForm: () => form }));
vi.mock('../hooks/useEditSubscriptionForm', () => ({ useEditSubscriptionForm: () => form }));
vi.mock('../hooks/useEditSocialMediaForm', () => ({ useEditSocialMediaForm: () => form }));
vi.mock('../hooks/useEditPurchasePage', () => ({ useEditPurchasePage: () => ({}) }));
vi.mock('../hooks/useEditSubscriptionPage', () => ({ useEditSubscriptionPage: () => ({}) }));
vi.mock('../hooks/useEditSocialMediaPage', () => ({ useEditSocialMediaPage: () => ({}) }));
vi.mock('../hooks/useEditFileSlots', () => ({
  useEditFileSlots: () => ({
    deletedVariantIds: [],
    existingSlots: [],
    newVariantSlots: [],
    variantDiffs: []
  })
}));
vi.mock('../hooks/useContentTypeAutoSelect', () => ({
  useContentTypeAutoSelect: () => ({ compatibleContentTypes: [] })
}));
vi.mock('../components/add-purchase/PublisherSeriesSection', () => ({
  PublisherSeriesSection: () => null
}));
vi.mock('../components/add-subscription/SubscriptionInfoSection', () => ({
  SubscriptionInfoSection: () => null
}));
vi.mock('../components/add-social-media/SocialMediaInfoSection', () => ({
  SocialMediaInfoSection: () => null
}));
vi.mock('../components/relations/EditRelationSection', () => ({
  EditRelationSection: () => <p>関連付け欄</p>
}));
vi.mock('../components/edit-content/EditContentPageScaffold', () => ({
  EditContentPageScaffold: (props: { form: unknown; renderShell: (f: unknown) => ReactNode }) =>
    props.renderShell(props.form)
}));
vi.mock('../components/edit-content/EditContentShell', () => ({
  EditContentShell: ({ diff, extraSectionSlot }: EditContentShellProps) => (
    <>
      <output>{diff.hasAnyChanges ? diff.relationRows?.map((r) => r.text) : '変更なし'}</output>
      {extraSectionSlot({
        fc: {},
        masterData: form.masterData as never,
        modifiedFields: new Set(),
        onResetField: () => {}
      })}
    </>
  )
}));

describe.each([
  ['購入', EditPurchaseContentPage],
  ['定額支援', EditSubscriptionContentPage],
  ['SNS', EditSocialMediaContentPage]
])('%sの編集ページの関連付け', (_label, Page) => {
  it('欄を出し、下書きの差分を変更の有無と確認に渡す', () => {
    render(
      <MemoryRouter initialEntries={['/contents/1']}>
        <Routes>
          <Route path='/contents/:id' element={<Page />} />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByText('関連付け欄')).toBeInTheDocument();
    expect(screen.getByText('挿絵「挿絵集」')).toBeInTheDocument();
  });
});
