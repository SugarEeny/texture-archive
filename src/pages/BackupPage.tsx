import { EXPORT_ITEMS } from '../components/export/exportItems';
import { ExportItemRow } from '../components/export/ExportItemRow';
import { BackupListSection } from '../components/backup/BackupListSection';
import { RestoreUploadSection } from '../components/backup/RestoreUploadSection';
import { RestoreConfirmDialog } from '../components/backup/RestoreConfirmDialog';
import { useExportDownload } from '../hooks/useExportDownload';
import { useBackupList } from '../hooks/useBackupList';
import { useBackupDownload } from '../hooks/useBackupDownload';
import { useBackupRestore } from '../hooks/useBackupRestore';
import { FLUSH_PX_5 } from '../utils/safeArea';

/** 復元後は SPA が持っている状態が全部古い。結果を読ませてからページごと作り直す */
function reloadPage() {
  window.location.assign('/admin/backup');
}

interface Props {
  /** テストで window.location を触らないための差し替え口 */
  onReload?: () => void;
}

const CARD = 'overflow-hidden rounded-xl border border-border bg-card shadow-raised';

/**
 * 管理画面のバックアップ。上から「いま落とす」「サーバーにある控え」「手元のファイルから復元」。
 * 落とす種目は `components/export/exportItems.ts` の配列で決まるので、増やすときにここは触らない。
 */
export default function BackupPage({ onReload = reloadPage }: Props) {
  const exportDownload = useExportDownload();
  const list = useBackupList();
  const backupDownload = useBackupDownload();
  const restore = useBackupRestore(list.refresh);
  const error = exportDownload.error ?? backupDownload.error ?? list.error;

  return (
    <div className={`h-full py-4 sm:py-5 ${FLUSH_PX_5}`}>
      <div className='mx-auto flex h-full max-w-3xl flex-col'>
        <h1 className='mb-1 shrink-0 text-lg font-semibold max-lg:sr-only'>バックアップ</h1>
        <p className='mb-4 shrink-0 text-sm text-muted-foreground'>
          サーバー上のデータを控えとして落とし、控えから戻します。
        </p>

        {error && (
          <div className='mb-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive'>
            {error}
          </div>
        )}

        <div className='min-h-0 flex-1 space-y-6 overflow-y-auto pb-6'>
          <section>
            <h2 className='mb-2 text-sm font-medium'>いま落とす</h2>
            <div className={`divide-y divide-border ${CARD}`}>
              {EXPORT_ITEMS.map((item) => (
                <ExportItemRow
                  key={item.id}
                  item={item}
                  isDownloading={exportDownload.downloadingId === item.id}
                  // 一時ファイルを作る処理なので同時に何本も走らせない
                  disabled={exportDownload.downloadingId !== null}
                  onDownload={() => exportDownload.download(item.id)}
                />
              ))}
            </div>
          </section>

          <section>
            <h2 className='mb-1 text-sm font-medium'>サーバーにある控え</h2>
            <p className='mb-2 text-xs text-muted-foreground'>
              CSV 取り込みや一括反映の前に自動で取られ、20 世代まで残ります。復元の直前にも 1
              つ増えます。
            </p>
            <div className={CARD}>
              <BackupListSection
                backups={list.backups}
                isLoading={list.isLoading}
                downloadingName={backupDownload.downloadingName}
                onDownload={backupDownload.download}
                onRestore={(name) => restore.begin({ kind: 'server', name })}
              />
            </div>
          </section>

          <section>
            <h2 className='mb-1 text-sm font-medium'>手元のファイルから復元</h2>
            <p className='mb-2 text-xs text-muted-foreground'>
              この画面から落とした控え（ta-backup-*.db）を選びます。検査してから確認を出します。
            </p>
            <div className={CARD}>
              <RestoreUploadSection onRestore={(file) => restore.begin({ kind: 'upload', file })} />
            </div>
          </section>
        </div>
      </div>

      <RestoreConfirmDialog
        step={restore.step}
        onConfirm={restore.confirm}
        onCancel={restore.cancel}
        onReload={onReload}
      />
    </div>
  );
}
