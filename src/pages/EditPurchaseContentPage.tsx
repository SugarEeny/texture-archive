import { useParams, useNavigate } from 'react-router-dom';
import { useEditPurchaseForm } from '../hooks/useEditPurchaseForm';
import { useEditFileSlots } from '../hooks/useEditFileSlots';
import { useContentDiff, pickDiffMasterNames } from '../hooks/useContentDiff';
import { useEditPurchasePage } from '../hooks/useEditPurchasePage';
import { useContentTypeAutoSelect } from '../hooks/useContentTypeAutoSelect';
import { PublisherSeriesSection } from '../components/add-purchase/PublisherSeriesSection';
import { EditRelationSection } from '../components/relations/EditRelationSection';
import { withRelationDiff } from '../hooks/relations/relationDraftDiff';
import { EditContentShell } from '../components/edit-content/EditContentShell';
import { EditContentPageScaffold } from '../components/edit-content/EditContentPageScaffold';
import { scrollToFirstError } from '../components/add-content/scrollToFirstError';
import type { ContentDetail } from '../types/ui';
import type { MasterData, PlatformType } from '../services/api';
import { formatPurchaseOwner, type PurchaseOwnerInitial } from '../utils/purchaseOwner';
import { releaseDateLabelOf } from '../utils/releaseDateLabel';

// このページは種別が固定。EditContentShell の platformTypeFilter と同じ定数を再利用することで、
// FIELD_LABELS.releaseDate（表からの手引き）との食い違い（typo）を型で防ぐ
// （releaseDateLabelOf 自体は string を受けるため、ここで型を絞らないと typo が黙って中立語に倒れる）
// export はテスト（releaseDateLabelOf(PLATFORM_TYPE) の検算）用。文字列リテラルなので
// react-refresh/only-export-components の allowConstantExport に該当し警告にならない
export const PLATFORM_TYPE: PlatformType = 'purchase';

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
  publisherName: 'パブリッシャー / 作者',
  seriesName: 'シリーズ'
};
const ERROR_FIELD_IDS: Record<string, string> = {
  title: 'field-title',
  publisher: 'field-publisher'
};
const ERROR_FIELD_ORDER = ['title', 'publisher'];

// 確認モーダルの差分は文字列 1 本で比べるので、種類つきの表記へ整形する（空なら空のまま）
const ownerDiffText = (o: { kind: PurchaseOwnerInitial['kind']; name: string }) =>
  o.name ? formatPurchaseOwner(o.kind, o.name) : '';
// サークルはパブリッシャー、作者はクリエイターのマスタを指す
const ownerDiffRef = (o: PurchaseOwnerInitial) => ({
  kind: o.kind === 'publisher' ? ('publishers' as const) : ('creators' as const),
  id: o.id,
  name: o.name
});

type FormState = ReturnType<typeof useEditPurchaseForm>;
type LoadedFormState = FormState & { content: ContentDetail; masterData: MasterData };

function EditPurchaseContentBody({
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
  const page = useEditPurchasePage(form, slots);
  const { compatibleContentTypes } = useContentTypeAutoSelect({
    masterData: form.masterData,
    fileSlots: [],
    contentTypeId: form.contentTypeId,
    setContentTypeId: form.setContentTypeId,
    restrictToGroup: true,
    // finalize 済みは保存レイアウトが確定しているので manga/cg ↔ image を候補から外す
    uploaded: form.content.path != null
  });
  const iv = form.initialValues
    ? {
        ...form.initialValues,
        publisherName: ownerDiffText(form.initialValues.purchaseOwner),
        ownerRef: ownerDiffRef(form.initialValues.purchaseOwner)
      }
    : null;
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
    initialValues: iv ?? ivDefault,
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
      publisherName: ownerDiffText({
        kind: form.purchaseOwnerKind,
        name: form.purchaseOwner[form.purchaseOwnerKind].name
      }),
      ownerRef: ownerDiffRef({
        kind: form.purchaseOwnerKind,
        ...form.purchaseOwner[form.purchaseOwnerKind]
      }),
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
    seriesName: form.seriesName,
    publisherName: form.purchaseOwner[form.purchaseOwnerKind].name,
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
      extraSectionSlot={({ fc, masterData, modifiedFields, onResetField }) => (
        <>
          <PublisherSeriesSection
            form={fc as Parameters<typeof PublisherSeriesSection>[0]['form']}
            masterData={masterData}
            modifiedFields={modifiedFields}
            onResetField={onResetField}
            ownerInitial={form.initialValues?.purchaseOwner}
          />
          <EditRelationSection content={form.content} drafts={form.relations} />
        </>
      )}
    />
  );
}

// 作品が変わったら（本体の入れ替えで新しい本体へ置き換え遷移するなど）ページを作り直す。
// 同じルートで :id だけ変わると、フォームが最初に描いた作品の値を持ち続けるため
export default function EditPurchaseContentPage() {
  const { id } = useParams<{ id: string }>();
  return <EditPurchaseContentRoute key={id} id={Number(id)} />;
}

function EditPurchaseContentRoute({ id }: { id: number }) {
  const navigate = useNavigate();
  const form = useEditPurchaseForm(id);
  return (
    <EditContentPageScaffold
      id={id}
      form={form}
      renderShell={(loaded) => (
        <EditPurchaseContentBody form={loaded as LoadedFormState} navigate={navigate} />
      )}
    />
  );
}
