import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { formatSize } from '../../utils/fileUtils';
import { StagingLeftoverList } from './StagingLeftoverList';
import { CleanupConfirmDialog } from './CleanupConfirmDialog';
import { useStorageCleanup, type UseStorageCleanupResult } from '../../hooks/useStorageCleanup';
import { CLEANUP_CONFIRM_TEXT, type CleanupKind } from './cleanupKinds';

/**
 * フックを内包した実配線用のラッパ。
 * admin のときだけ描画されるので、非 admin では削除候補の走査そのものが走らない。
 */
export function CleanupSectionContainer({ onChanged }: { onChanged: () => void }) {
  const cleanup = useStorageCleanup(onChanged);
  return <CleanupSection cleanup={cleanup} />;
}

interface CleanupSectionProps {
  cleanup: UseStorageCleanupResult;
}

/**
 * 削除操作。admin にのみ描画する（実体の認可はサーバー側の requireAdmin）。
 * 対象が 0 件のブロックはボタンごと出さない。
 */
export function CleanupSection({ cleanup }: CleanupSectionProps) {
  const [pending, setPending] = useState<CleanupKind | null>(null);
  const { targets, busy, error, skippedCount, selectedStagingIds } = cleanup;

  const pendingBytes = (): number => {
    if (!targets) return 0;
    if (pending === 'pageCache') return targets.pageCache.bytes;
    if (pending === 'transcode') return targets.transcode.items.reduce((a, i) => a + i.bytes, 0);
    if (pending === 'inboxThumbnails') return targets.inboxThumbnails.bytes;
    if (pending === 'inboxProfileImages') return targets.inboxProfileImages.bytes;
    if (pending === 'inboxFiles') return targets.inboxFiles.bytes;
    return targets.staging.items
      .filter((item) => selectedStagingIds.includes(item.contentId))
      .reduce((a, i) => a + i.bytes, 0);
  };

  const confirm = (): void => {
    const kind = pending;
    setPending(null);
    if (kind === 'pageCache') void cleanup.deletePageCache();
    else if (kind === 'staging') void cleanup.deleteStaging();
    else if (kind === 'transcode') void cleanup.deleteTranscode();
    else if (kind === 'inboxThumbnails') void cleanup.deleteInboxThumbnails();
    else if (kind === 'inboxProfileImages') void cleanup.deleteInboxProfileImages();
    else if (kind === 'inboxFiles') void cleanup.deleteInboxFiles();
  };

  const stagingItems = targets?.staging.items ?? [];
  const transcodeItems = targets?.transcode.items ?? [];
  const pageCacheBytes = targets?.pageCache.bytes ?? 0;
  const inboxThumbnails = targets?.inboxThumbnails ?? { count: 0, bytes: 0 };
  const inboxProfileImages = targets?.inboxProfileImages ?? { count: 0, bytes: 0 };
  const inboxFiles = targets?.inboxFiles ?? { count: 0, bytes: 0 };
  const nothingToClean =
    pageCacheBytes === 0 &&
    stagingItems.length === 0 &&
    transcodeItems.length === 0 &&
    inboxThumbnails.count === 0 &&
    inboxProfileImages.count === 0 &&
    inboxFiles.count === 0;

  return (
    <section className='rounded-lg border border-border bg-card p-4'>
      <h2 className='flex items-center gap-2 text-sm font-medium'>
        <Trash2 size={16} />
        不要データの削除
      </h2>

      {error && <p className='mt-2 text-sm text-destructive'>{error}</p>}
      {skippedCount > 0 && (
        <p className='mt-2 text-sm text-muted-foreground'>
          {skippedCount}件はアップロード進行中のためスキップしました
        </p>
      )}

      {nothingToClean ? (
        <p className='mt-2 text-sm text-muted-foreground'>削除できるデータはありません</p>
      ) : (
        <div className='mt-3 space-y-4'>
          {pageCacheBytes > 0 && (
            <Block
              label='ページキャッシュ'
              note={`${formatSize(pageCacheBytes)}。削除しても再表示時に作り直されます`}
              action='ページキャッシュを削除'
              busy={busy}
              onClick={() => setPending('pageCache')}
            />
          )}

          {transcodeItems.length > 0 && (
            <Block
              label='トランスコード残骸'
              note={`${transcodeItems.length}件。再生中のセッションは対象外です`}
              action='トランスコード残骸を削除'
              busy={busy}
              onClick={() => setPending('transcode')}
            />
          )}

          {inboxThumbnails.count > 0 && (
            <Block
              label='採録サムネイルの孤児'
              note={`${inboxThumbnails.count}件・${formatSize(inboxThumbnails.bytes)}。どの採録からも参照されていない画像です`}
              action='採録サムネイルを削除'
              busy={busy}
              onClick={() => setPending('inboxThumbnails')}
            />
          )}

          {inboxProfileImages.count > 0 && (
            <Block
              label='プロフィール・プランの画像の孤児'
              note={`${inboxProfileImages.count}件・${formatSize(inboxProfileImages.bytes)}。どのプロフィール・プランからも参照されていない画像です`}
              action='プロフィール・プランの画像を削除'
              busy={busy}
              onClick={() => setPending('inboxProfileImages')}
            />
          )}

          {inboxFiles.count > 0 && (
            <Block
              label='採録の作品ファイルの残骸'
              note={`${inboxFiles.count}件・${formatSize(inboxFiles.bytes)}。受信途中のまま放置された作品ファイルです`}
              action='作品ファイルの残骸を削除'
              busy={busy}
              onClick={() => setPending('inboxFiles')}
            />
          )}

          {stagingItems.length > 0 && (
            <div>
              <p className='text-sm'>アップロード残骸</p>
              <StagingLeftoverList
                items={stagingItems}
                selectedIds={selectedStagingIds}
                onToggle={cleanup.toggleStaging}
              />
              <button
                type='button'
                onClick={() => setPending('staging')}
                disabled={busy || selectedStagingIds.length === 0}
                className='mt-2 rounded-sm border border-border px-3 py-1.5 text-xs hover:bg-accent disabled:opacity-50'
              >
                選択した残骸を削除（{selectedStagingIds.length}件）
              </button>
            </div>
          )}
        </div>
      )}

      <CleanupConfirmDialog
        open={pending !== null}
        title={pending ? CLEANUP_CONFIRM_TEXT[pending].title : ''}
        description={pending ? CLEANUP_CONFIRM_TEXT[pending].description : ''}
        bytes={pendingBytes()}
        onConfirm={confirm}
        onCancel={() => setPending(null)}
      />
    </section>
  );
}

function Block({
  label,
  note,
  action,
  busy,
  onClick
}: {
  label: string;
  note: string;
  action: string;
  busy: boolean;
  onClick: () => void;
}) {
  return (
    <div className='flex items-center justify-between gap-3'>
      <div className='min-w-0'>
        <p className='text-sm'>{label}</p>
        <p className='text-xs text-muted-foreground'>{note}</p>
      </div>
      <button
        type='button'
        onClick={onClick}
        disabled={busy}
        className='shrink-0 rounded-sm border border-border px-3 py-1.5 text-xs hover:bg-accent disabled:opacity-50'
      >
        {action}
      </button>
    </div>
  );
}
