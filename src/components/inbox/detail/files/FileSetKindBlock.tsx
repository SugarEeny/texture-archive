import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DESTRUCTIVE_OUTLINE_CLASS } from '@/components/common/destructiveStyles';
import { taskProgressPercent } from '@/utils/backgroundTaskLabel';
import { COLLECTED_FILE_KIND_ICONS } from '@/utils/collected/collectedFileKindIcons';
import {
  COLLECTED_FILE_KIND_LABELS,
  COLLECTED_FILE_SET_WORDING,
  type FileSetPanelView
} from '@/utils/collected/collectedFileSetView';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import { FileSetNameList } from './FileSetNameList';
import { FileSetReadyBlock } from './FileSetReadyBlock';
import { FileSetStatusRows } from './FileSetStatusRows';
// server/helpers 配下は Prisma 非依存の型ファイルなので写さず import する
import type { CollectedFileKind } from '../../../../../server/helpers/inbox/files/collectedFilesSchema';

interface Props {
  collectedId: number;
  kind: CollectedFileKind;
  view: FileSetPanelView;
  /** 取り込み先の作品の題名（imported のリンク文言） */
  contentTitle?: string | null;
  /** 完了・欠けの「削除」（右上）。確認モーダルは呼び出し側が持つ */
  onDelete: () => void;
  /** 受信中の「破棄」（右上） */
  onDiscard: () => void;
}

/** 見出しの状態表示。完了 / 受信中 61% / 受信待ち / 取り込み済み / 一部欠け。none は出さない */
function statusLabelOf(view: FileSetPanelView): string | null {
  switch (view.kind) {
    case 'ready':
      return '完了';
    case 'missing':
      return '一部欠け';
    case 'imported':
      return '取り込み済み';
    case 'none':
      return null;
    case 'receiving': {
      const label = view.active
        ? COLLECTED_FILE_SET_WORDING.rowBadge.receiving
        : COLLECTED_FILE_SET_WORDING.rowBadge.waiting;
      const percent =
        view.receivedBytes !== null
          ? taskProgressPercent(view.receivedBytes, view.totalBytes)
          : null;
      return percent === null ? label : `${label} ${percent}%`;
    }
  }
}

/** 右上の操作。完了・欠けは削除、受信中は破棄、それ以外は無し */
function ActionButton({
  view,
  onDelete,
  onDiscard
}: Pick<Props, 'view' | 'onDelete' | 'onDiscard'>) {
  if (view.kind === 'receiving') {
    return (
      <Button
        type='button'
        variant='outline'
        size='sm'
        onClick={() => onDiscard()}
        className={`shrink-0 whitespace-nowrap ${DESTRUCTIVE_OUTLINE_CLASS}`}
      >
        破棄
      </Button>
    );
  }
  if (view.kind === 'ready' || view.kind === 'missing') {
    return (
      <Button
        type='button'
        variant='outline'
        size='sm'
        onClick={() => onDelete()}
        className={`shrink-0 whitespace-nowrap ${DESTRUCTIVE_OUTLINE_CLASS}`}
      >
        <Trash2 size={14} />
        削除
      </Button>
    );
  }
  return null;
}

function ReadyBody({
  collectedId,
  kind,
  view
}: {
  collectedId: number;
  kind: CollectedFileKind;
  view: Extract<FileSetPanelView, { kind: 'ready' }>;
}) {
  // images / text は先頭サムネ付きの行、音声・動画・その他は要約 + 名前の一覧
  if (kind === 'images' || kind === 'text') {
    return <FileSetReadyBlock collectedId={collectedId} kind={kind} view={view} />;
  }
  return (
    <div className='flex flex-col gap-2 p-3.5'>
      <div>
        <p className='truncate text-sm font-semibold'>{view.summaryLabel}</p>
        <p className='mt-0.5 text-xs tabular-nums text-muted-foreground'>{view.completedAtLabel}</p>
      </div>
      <FileSetNameList names={view.names ?? []} unit={COLLECTED_FILE_KIND_LABELS[kind].unit} />
    </div>
  );
}

/**
 * 右パネル「作品ファイル」節の 1 種類ぶんのブロック（承認済み 2-A）。
 * 見出し（種類のアイコン + ラベル + 状態）の右上に削除 / 破棄を置き、本体は状態ごとに
 * 既存の `FileSetReadyBlock` / `FileSetStatusRows`（ボタン無しで）を使う
 */
export function FileSetKindBlock({
  collectedId,
  kind,
  view,
  contentTitle,
  onDelete,
  onDiscard
}: Props) {
  const Icon = COLLECTED_FILE_KIND_ICONS[kind];
  const status = statusLabelOf(view);

  return (
    <section className='overflow-hidden rounded-xl border border-border'>
      <header className='flex items-center justify-between gap-2 p-3'>
        <div className='flex min-w-0 items-center gap-2'>
          <Icon size={16} className='shrink-0 text-muted-foreground' />
          <h4 className='text-sm font-semibold'>{COLLECTED_FILE_KIND_LABELS[kind].label}</h4>
          {view.kind === 'receiving' && view.active && (
            <BrandSpinner
              size={12}
              data-testid='file-set-spinner'
              className='text-muted-foreground'
            />
          )}
          {status && <span className='text-xs tabular-nums text-muted-foreground'>{status}</span>}
        </div>
        <ActionButton view={view} onDelete={onDelete} onDiscard={onDiscard} />
      </header>
      {view.kind === 'ready' && <ReadyBody collectedId={collectedId} kind={kind} view={view} />}
      <FileSetStatusRows view={view} contentTitle={contentTitle} />
    </section>
  );
}
