import { CheckCircle2, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { DESTRUCTIVE_OUTLINE_CLASS } from '@/components/common/destructiveStyles';
import { taskProgressPercent } from '@/utils/backgroundTaskLabel';
import {
  COLLECTED_FILE_SET_WORDING,
  type FileSetPanelView
} from '@/utils/collected/collectedFileSetView';
import { BrandSpinner } from '@/components/common/BrandSpinner';

interface Props {
  view: FileSetPanelView;
  /** `GET /files` 自体の失敗（`useCollectedFileSets` の error）。view より優先して1行だけ出す */
  fetchError?: string | null;
  /** 取り込み先の作品の題名（分かれば）。imported 状態のリンク文言に使う。無ければ汎用文言 */
  contentTitle?: string | null;
  /** 受信中「破棄」ボタン。押すと親へ通知するだけ。省略するとボタンを出さない */
  onDiscardPending?: () => void;
  /** 欠け状態「削除」ボタン。押すと親へ通知するだけ。省略するとボタンを出さない */
  onDeleteMissing?: () => void;
}

const WORDING = COLLECTED_FILE_SET_WORDING;

function FetchErrorRow({ message }: { message: string }) {
  return (
    <div className='flex items-center gap-2 p-3'>
      <TriangleAlert size={16} className='shrink-0 text-destructive' />
      <span className='text-sm text-muted-foreground'>{message}</span>
    </div>
  );
}

function ConcurrentRow({ active }: { active: boolean }) {
  return (
    <div className='flex items-center gap-2 p-2.5'>
      <BrandSpinner
        size={16}
        paused={!active}
        data-testid='concurrent-spinner'
        className='text-muted-foreground/60'
      />
      <span className='text-xs text-muted-foreground'>{WORDING.concurrentReceiving}</span>
    </div>
  );
}

function ReceivingRow({
  view,
  onDiscard
}: {
  view: Extract<FileSetPanelView, { kind: 'receiving' }>;
  onDiscard?: () => void;
}) {
  // バーの値は件数（received/total）ではなくバイト数（receivedBytes/totalBytes）。
  // 「受信中 N / M」の件数表示はそのまま received/total（U-B2a から変更なし）
  const percent =
    view.receivedBytes !== null
      ? (taskProgressPercent(view.receivedBytes, view.totalBytes) ?? 0)
      : null;
  // 一覧の行と同じ呼び方にそろえる（通信していなければ「受信待ち」）
  const receivingLabel = view.active
    ? COLLECTED_FILE_SET_WORDING.rowBadge.receiving
    : COLLECTED_FILE_SET_WORDING.rowBadge.waiting;
  return (
    <div className='flex flex-col gap-2 p-3'>
      <div className='flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between'>
        <p className='text-sm tabular-nums'>
          {view.received !== null
            ? `${receivingLabel} ${view.received} / ${view.total}`
            : receivingLabel}{' '}
          · {view.elapsedLabel}
        </p>
        {onDiscard && (
          <Button
            type='button'
            variant='outline'
            size='sm'
            onClick={() => onDiscard()}
            className='self-end whitespace-nowrap lg:self-auto'
          >
            破棄
          </Button>
        )}
      </div>
      {percent !== null && (
        <div className='h-1.5 overflow-hidden rounded-full bg-muted'>
          <div
            className='h-full rounded-full bg-primary transition-[width] duration-300'
            style={{ width: `${percent}%` }}
            data-testid='file-set-receiving-bar'
          />
        </div>
      )}
      {view.stale && (
        <p className='flex items-center gap-1 text-xs text-warning'>
          <TriangleAlert size={14} />
          {WORDING.stale}
        </p>
      )}
    </div>
  );
}

function ImportedRow({
  view,
  contentTitle
}: {
  view: Extract<FileSetPanelView, { kind: 'imported' }>;
  contentTitle?: string | null;
}) {
  return (
    <div className='flex flex-col gap-1 p-3'>
      <div className='flex items-center gap-1.5'>
        <CheckCircle2 size={16} className='shrink-0 text-success' />
        <span className='text-sm'>{WORDING.imported}</span>
      </div>
      {view.contentDeleted ? (
        <p className='text-xs text-muted-foreground'>{WORDING.contentDeleted}</p>
      ) : (
        view.contentId !== null && (
          <div className='flex flex-wrap items-baseline gap-x-2 gap-y-0.5'>
            <Link
              to={`/contents/${view.contentId}`}
              className='text-xs font-medium text-primary hover:underline'
            >
              {contentTitle ?? '対象の作品'}を開く
            </Link>
            <span className='text-xs tabular-nums text-muted-foreground'>
              {view.atLabel} に取り込み
            </span>
          </div>
        )
      )}
    </div>
  );
}

function MissingRow({ onDelete }: { onDelete?: () => void }) {
  return (
    <div className='flex flex-col gap-2 p-3 lg:flex-row lg:items-center lg:justify-between'>
      <div className='flex items-center gap-1.5'>
        <TriangleAlert size={16} className='shrink-0 text-destructive' />
        <span className='text-sm'>{WORDING.missing}</span>
      </div>
      {onDelete && (
        <Button
          type='button'
          variant='outline'
          size='sm'
          onClick={() => onDelete()}
          className={`self-end whitespace-nowrap lg:self-auto ${DESTRUCTIVE_OUTLINE_CLASS}`}
        >
          削除
        </Button>
      )}
    </div>
  );
}

/**
 * 右パネル「作品ファイル」節・非完了状態の行群（承認済みデザイン B-1）。
 *
 * `FileSetReadyBlock`（完了・未取り込み）以外の全状態をここでまとめる: 受信中（+放置）/
 * 取り込み済み（+作品は削除済み）/ 欠け / 取得失敗 / 並走（完了と受信中が同時）。
 * どれも `buildFileSetPanelView` の結果をそのまま受け、ここでは状態を再計算しない。
 * `view.kind === 'ready'` はこのコンポーネントの対象外（`FileSetReadyBlock` が描く）だが、
 * 並走中（`concurrentReceiving`）だけはここが追加の1行を出す。
 *
 * **外枠（角丸+枠線）・行間の divider は持たない。** キャンバス（B1）では ready と並走注記が
 * 1つの箱を共有する構造のため、箱と divider は呼び出し側（`CollectedFilesSection`、U-B2b）が
 * 持つ。ここは「箱の中身」の1行ぶんだけを描く
 */
export function FileSetStatusRows({
  view,
  fetchError,
  contentTitle,
  onDiscardPending,
  onDeleteMissing
}: Props) {
  if (fetchError) return <FetchErrorRow message={fetchError} />;

  switch (view.kind) {
    case 'receiving':
      return <ReceivingRow view={view} onDiscard={onDiscardPending} />;
    case 'imported':
      return <ImportedRow view={view} contentTitle={contentTitle} />;
    case 'missing':
      return <MissingRow onDelete={onDeleteMissing} />;
    case 'ready':
      return view.concurrentReceiving ? (
        <ConcurrentRow active={view.concurrentActive ?? false} />
      ) : null;
    case 'none':
      return null;
  }
}
