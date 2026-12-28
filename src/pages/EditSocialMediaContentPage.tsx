import { useParams, useNavigate } from 'react-router-dom';
import { useEditSocialMediaForm } from '../hooks/useEditSocialMediaForm';
import { useEditFileSlots } from '../hooks/useEditFileSlots';
import { useContentDiff, pickDiffMasterNames } from '../hooks/useContentDiff';
import { useEditSocialMediaPage } from '../hooks/useEditSocialMediaPage';
import { useContentTypeAutoSelect } from '../hooks/useContentTypeAutoSelect';
import { SocialMediaInfoSection } from '../components/add-social-media/SocialMediaInfoSection';
import { EditRelationSection } from '../components/relations/EditRelationSection';
import { withRelationDiff } from '../hooks/relations/relationDraftDiff';
import { EditContentShell } from '../components/edit-content/EditContentShell';
import { EditContentPageScaffold } from '../components/edit-content/EditContentPageScaffold';
import { scrollToFirstError } from '../components/add-content/scrollToFirstError';
import type { ContentDetail } from '../types/ui';
import type { MasterData, PlatformType } from '../services/api';
import { releaseDateLabelOf } from '../utils/releaseDateLabel';

// このページは種別が固定。EditContentShell の platformTypeFilter と同じ定数を再利用することで、
// FIELD_LABELS.releaseDate との食い違い（typo）を型で防ぐ
const PLATFORM_TYPE: PlatformType = 'social_media';

const FIELD_LABELS = {
  title: 'タイトル',
  contentTypeId: '作品形式',
  maturityRatingId: 'レーティング',
  platformId: 'プラットフォーム',
  releaseDate: releaseDateLabelOf(PLATFORM_TYPE),
  score: '評価',
  volNumber: '巻数',
  externalId: '外部作品ID',
  url: '商品ページ URL',
  description: '紹介文',
  publisherName: '作者名',
  seriesName: 'シリーズ'
};
const ERROR_FIELD_IDS: Record<string, string> = {
  title: 'field-title',
  author: 'field-author'
};
const ERROR_FIELD_ORDER = ['title', 'author'];

type FormState = ReturnType<typeof useEditSocialMediaForm>;
type LoadedFormState = FormState & { content: ContentDetail; masterData: MasterData };

function EditSocialMediaContentBody({
  form,
  navigate
}: {
  form: LoadedFormState;
  navigate: ReturnType<typeof useNavigate>;
}) {
  const slots = useEditFileSlots(form.content, {
    contentTypeId: form.contentTypeId,
    masterData: form.masterData,
    setError: form.setError
  });
  const page = useEditSocialMediaPage(form, slots);
  const { compatibleContentTypes } = useContentTypeAutoSelect({
    masterData: form.masterData,
    fileSlots: [],
    contentTypeId: form.contentTypeId,
    setContentTypeId: form.setContentTypeId,
    restrictToGroup: true,
    // finalize 済みは保存レイアウトが確定しているので manga/cg ↔ image を候補から外す
    uploaded: form.content.path != null
  });
  const iv = form.initialValues;
  const ivDefault = {
    title: '',
    contentTypeId: '',
    maturityRatingId: '',
    platformId: '' as number | '',
    releaseDate: '',
    score: null as number | null,
    volNumber: '',
    externalId: '',
    url: '',
    description: '',
    publisherName: '',
    seriesName: '',
    tags: [] as typeof form.tags,
    creators: [] as typeof form.creators
  };
  const contentDiff = useContentDiff({
    masterNames: pickDiffMasterNames(form.masterData),
    initialValues: iv
      ? {
          title: iv.title,
          contentTypeId: iv.contentTypeId,
          maturityRatingId: iv.maturityRatingId,
          platformId: iv.platformId,
          releaseDate: iv.releaseDate,
          score: iv.score,
          volNumber: iv.volNumber ?? '',
          externalId: iv.externalId,
          url: iv.url,
          description: iv.description,
          publisherName: iv.authorName,
          ownerRef: { kind: 'creators', id: iv.authorId, name: iv.authorName },
          seriesName: iv.seriesName ?? '',
          tags: iv.tags,
          creators: iv.creators
        }
      : ivDefault,
    currentValues: {
      title: form.title,
      contentTypeId: form.contentTypeId,
      maturityRatingId: form.maturityRatingId,
      platformId: form.platformId,
      releaseDate: form.releaseDate,
      score: form.score,
      volNumber: form.volNumber ?? '',
      externalId: form.externalId,
      url: form.url,
      description: form.description,
      publisherName: form.authorName,
      ownerRef: { kind: 'creators', id: form.authorId, name: form.authorName },
      seriesName: form.seriesName,
      tags: form.tags,
      creators: form.creators
    },
    variantsToDelete: slots.deletedVariantIds.map((cid) => {
      const s = slots.existingSlots.find((sl) => sl.contentId === cid);
      return { contentId: cid, label: s?.label ?? null };
    }),
    newVariantsCount: slots.newVariantSlots.length,
    hasFileChanges: slots.hasFileChanges,
    hasRebuildChanges: slots.hasRebuildChanges,
    thumbnailModified: page.thumbnailModified,
    hasSlotLabelChanges: slots.hasSlotLabelChanges,
    hasVariantMetaChanges: slots.hasVariantMetaChanges,
    variantDiffs: slots.variantDiffs,
    fieldLabels: FIELD_LABELS
  });
  const diff = withRelationDiff(contentDiff, form.relations);

  const previewProps = {
    title: form.title,
    contentTypeId: form.contentTypeId,
    contentTypeName: form.masterData.contentTypes.find((c) => c.id === form.contentTypeId)?.name,
    score: form.score,
    thumbnailPreview: page.thumbnailPreview,
    publisherName: form.authorName,
    seriesName: form.seriesName,
    creators: form.creators.map((c) => ({ name: c.name })),
    tags: form.tags.map((t) => ({ name: t.name })),
    platformName: form.masterData.platforms.find((p) => String(p.id) === String(form.platformId))
      ?.name,
    addedAt: form.content.createdAt
  };

  return (
    <EditContentShell
      form={form}
      slots={slots}
      page={page}
      diff={diff}
      previewProps={previewProps}
      scrollToFirstError={(fe) => scrollToFirstError(fe, ERROR_FIELD_ORDER, ERROR_FIELD_IDS)}
      compatibleContentTypes={compatibleContentTypes}
      platformTypeFilter={PLATFORM_TYPE}
      onCancel={() => navigate(`/contents/${form.content.id}`)}
      extraSectionSlot={() => (
        <>
          <SocialMediaInfoSection
            authorName={form.authorName}
            setAuthorName={form.setAuthorName}
            onSelectAuthor={form.selectAuthor}
            seriesName={form.seriesName}
            setSeriesName={form.setSeriesName}
            volNumber={form.volNumber}
            setVolNumber={form.setVolNumber}
            authorError={form.formErrors.author}
            contentTypeId={form.contentTypeId}
            contentTypes={form.masterData.contentTypes}
            modifiedFields={form.modifiedFields}
            onResetField={form.resetField}
          />
          <EditRelationSection content={form.content} drafts={form.relations} />
        </>
      )}
    />
  );
}

// 作品が変わったら（本体の入れ替えで新しい本体へ置き換え遷移するなど）ページを作り直す。
// 同じルートで :id だけ変わると、フォームが最初に描いた作品の値を持ち続けるため
export default function EditSocialMediaContentPage() {
  const { id } = useParams<{ id: string }>();
  return <EditSocialMediaContentRoute key={id} id={Number(id)} />;
}

function EditSocialMediaContentRoute({ id }: { id: number }) {
  const navigate = useNavigate();
  const form = useEditSocialMediaForm(id);
  return (
    <EditContentPageScaffold
      id={id}
      form={form}
      renderShell={(loaded) => (
        <EditSocialMediaContentBody form={loaded as LoadedFormState} navigate={navigate} />
      )}
    />
  );
}
