import { useEntitySuggestions } from '../../contexts/useEntitySuggestions';
import type { ContentDiff } from '../../hooks/useContentDiff';
import type { DraftChangeSummary } from '../../utils/articleDrafts/articleDraftSummary';
import { UnifiedModal } from '../UnifiedModal';
import { Button } from '../ui/button';
import { buildEditConfirmView } from './confirm/buildEditConfirmView';
import type { ConfirmEntitySources } from './confirm/confirmEntityVisual';
import { ConfirmWarnings } from './confirm/ConfirmWarnings';
import { EditConfirmBody } from './confirm/EditConfirmBody';
import { ConfirmBookmarkCarry } from './confirm/ConfirmBookmarkCarry';
import { kindOfType } from '../bookmarkList/bookmarkListEntry';
import { useBookmarkCarryPreview } from '../../hooks/useBookmarkCarryPreview';
import {
  buildBookmarkCarryPreviewInput,
  type BookmarkCarryPreviewInput
} from '../../hooks/pageBase/buildBookmarkCarryPreviewInput';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** articleChanges は記事の追加 / 更新 / 削除（見出しだけで本文は含まない） */
  diff: ContentDiff & { articleChanges?: DraftChangeSummary | null };
  onConfirm: () => void;
  isSubmitting: boolean;
  /** サムネイルの変更前 / 後の URL（無ければ null / 空文字） */
  thumbnail?: { before: string | null; after: string | null };
  /** プラットフォームのアイコンを引く元（masterData.platforms） */
  platforms?: ConfirmEntitySources['platforms'];
  /** 渡すと、再構築があるとき「ブックマークの行方」を取りに行って警告欄に出す */
  carryInput?: BookmarkCarryPreviewInput;
}

const NO_THUMB = { before: null, after: null };
const NO_PLATFORMS: ConfirmEntitySources['platforms'] = [];

/** 開いている間だけ組み立てる中身（候補ランキングの読み込みも開いた時だけ） */
function Content({
  diff,
  onConfirm,
  onCancel,
  isSubmitting,
  thumbnail,
  platforms,
  carryInput
}: Required<Pick<Props, 'thumbnail' | 'platforms'>> &
  Pick<Props, 'diff' | 'onConfirm' | 'isSubmitting' | 'carryInput'> & { onCancel: () => void }) {
  const { creators, publishers, series } = useEntitySuggestions();
  const sources: ConfirmEntitySources = { creators, publishers, series, platforms };
  const carry = carryInput ? buildBookmarkCarryPreviewInput(carryInput) : null;
  const preview = useBookmarkCarryPreview({
    contentId: carryInput?.contentId ?? 0,
    enabled: !!carry && diff.hasRebuildChanges,
    getBody: () => carry?.body ?? { slots: [] }
  });
  const view = buildEditConfirmView(
    { ...diff, fileRebuildRoute: carry?.fileRebuildRoute },
    thumbnail
  );
  return (
    <>
      <div className='space-y-1 border-b border-border px-6 py-4'>
        <h2 className='text-lg font-semibold'>変更内容の確認</h2>
        {view.summary && <p className='text-xs text-muted-foreground'>{view.summary}</p>}
      </div>
      {view.warnings.showWarnings && (
        <div className='px-6 pt-4'>
          <ConfirmWarnings
            warnings={view.warnings}
            bookmarkCarry={
              preview.show && preview.state && carryInput ? (
                <ConfirmBookmarkCarry
                  state={preview.state}
                  kind={kindOfType(carryInput.contentTypeId)}
                  workThumb={thumbnail.before}
                />
              ) : undefined
            }
          />
        </div>
      )}
      <div className='flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 py-4'>
        <EditConfirmBody view={view} sources={sources} />
      </div>
      <div className='flex justify-end gap-2 border-t border-border px-6 py-4'>
        <Button variant='outline' onClick={onCancel} disabled={isSubmitting}>
          キャンセル
        </Button>
        <Button variant={view.confirm.variant} onClick={onConfirm} disabled={isSubmitting}>
          {isSubmitting ? '更新中...' : view.confirm.label}
        </Button>
      </div>
    </>
  );
}

export function EditConfirmModal({
  open,
  onOpenChange,
  diff,
  onConfirm,
  isSubmitting,
  thumbnail = NO_THUMB,
  platforms = NO_PLATFORMS,
  carryInput
}: Props) {
  return (
    <UnifiedModal
      open={open}
      onOpenChange={onOpenChange}
      className='@container flex max-h-full w-[min(720px,90vw)] max-w-none flex-col p-0'
    >
      {open && (
        <Content
          diff={diff}
          onConfirm={onConfirm}
          onCancel={() => onOpenChange(false)}
          isSubmitting={isSubmitting}
          thumbnail={thumbnail}
          platforms={platforms}
          carryInput={carryInput}
        />
      )}
    </UnifiedModal>
  );
}
