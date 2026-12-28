import { useState } from 'react';
import { FileSetKindBlock } from './files/FileSetKindBlock';
import { FileSetStatusRows } from './files/FileSetStatusRows';
import {
  CollectedFilesDeleteDialog,
  type CollectedFilesDeleteDialogKind
} from './CollectedFilesDeleteDialog';
import type { FileSetGroupBlock } from '../../../hooks/inbox/useCollectedFileSets';
// server/helpers 配下は Prisma 非依存の型ファイルなので写さず import する（collectedFileSetView.ts と同じ理由）
import type { CollectedFileKind } from '../../../../server/helpers/inbox/files/collectedFilesSchema';

interface Props {
  collectedId: number;
  /** 取り込み先作品の題名（分かれば）。imported 状態のリンク文言に使う。無ければ汎用文言 */
  contentTitle?: string | null;
  /** 以下 `useCollectedFileSets` の戻り値をそのまま渡す。groups は種類ごとのブロック（表示の順） */
  groups: FileSetGroupBlock[];
  error: string | null;
  busy: boolean;
  opError: string | null;
  deleteComplete: (setId: number) => Promise<void> | void;
  discardPending: (kind: CollectedFileKind) => Promise<void> | void;
}

/** 確認待ちの操作。どの種類のどの束に効かせるかを持つ */
interface PendingConfirm {
  action: CollectedFilesDeleteDialogKind;
  kind: CollectedFileKind;
  setId: number | null;
}

const HEADING_CLASS = 'text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase';

/**
 * 右パネル「作品ファイル」節（承認済み 2-A）。種類ごとのブロック（`FileSetKindBlock`）を縦に積む。
 * 見えるブロックが無く取得失敗でもなければ節ごと出さない。取得失敗は種類に依らず 1 行だけ出す。
 *
 * 削除・破棄はどちらも確認モーダル（`CollectedFilesDeleteDialog`）を経由する
 * （破棄も確認を要すると判断した根拠は同ダイアログの JSDoc 参照）。確認が済むまで
 * 「どの種類の何を」効かせるかは `PendingConfirm` が持つ
 */
export function CollectedFilesSection({
  collectedId,
  contentTitle,
  groups,
  error,
  busy,
  opError,
  deleteComplete,
  discardPending
}: Props) {
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);

  const visible = groups.filter((g) => g.view.kind !== 'none');
  if (visible.length === 0 && error === null) return null;

  const handleConfirm = () => {
    if (confirm?.action === 'delete') {
      if (confirm.setId !== null) void deleteComplete(confirm.setId);
    } else if (confirm?.action === 'discard') {
      void discardPending(confirm.kind);
    }
    setConfirm(null);
  };

  return (
    <section className='flex flex-col gap-2'>
      <h3 className={HEADING_CLASS}>作品ファイル</h3>
      {error !== null ? (
        <div className='overflow-hidden rounded-xl border border-border'>
          <FileSetStatusRows view={{ kind: 'none' }} fetchError={error} />
        </div>
      ) : (
        visible.map((g) => (
          <FileSetKindBlock
            key={g.kind}
            collectedId={collectedId}
            kind={g.kind}
            view={g.view}
            contentTitle={contentTitle}
            onDelete={() => setConfirm({ action: 'delete', kind: g.kind, setId: g.completeSetId })}
            onDiscard={() => setConfirm({ action: 'discard', kind: g.kind, setId: null })}
          />
        ))
      )}
      {opError !== null && <p className='text-xs text-destructive'>{opError}</p>}
      <CollectedFilesDeleteDialog
        open={confirm !== null}
        kind={confirm?.action ?? null}
        busy={busy}
        onConfirm={handleConfirm}
        onCancel={() => setConfirm(null)}
      />
    </section>
  );
}
