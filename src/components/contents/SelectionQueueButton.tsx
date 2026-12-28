import { useState } from 'react';
import { ListPlus } from 'lucide-react';
import { Button } from '../ui/button';
import { useContentSelectionCtx } from '../../contexts/ContentSelectionContext';
import { usePlayQueueActions } from '../../hooks/usePlayQueueActions';
import { buildQueueFromTracks } from '../../utils/playQueueBuild';
import { api } from '../../services/api';
import { logger } from '../../utils/logger';

interface Notice {
  text: string;
  /** false は成功（落ち着いたトーン）。それ以外は warning */
  warn: boolean;
}

/**
 * 選択モードバーの「キューに追加」。選んだ順（selectedIds の挿入順）で
 * 再生キューの**末尾**へ足す — play ではないので再生中のものは止めない。
 * 追加後も選択は解除しない（SelectionListMenu と同じ方針。続けて別の操作もできるように）。
 */
export function SelectionQueueButton() {
  const { selectedIds } = useContentSelectionCtx();
  const { enqueue, canPlay } = usePlayQueueActions();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  // 選択が変わったら注意行を消す。effect ではなく、前回の selectedIds をレンダー中に
  // 比較して更新する「prev state」パターン（effect 内 setState は lint が弾く）
  const [prevSelectedIds, setPrevSelectedIds] = useState(selectedIds);
  if (selectedIds !== prevSelectedIds) {
    setPrevSelectedIds(selectedIds);
    setNotice(null);
  }

  if (!canPlay) return null;

  const handleClick = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const ids = [...selectedIds].map(Number).filter(Number.isFinite);
      const res = await api.getPlayQueueByIds(ids);
      const queue = buildQueueFromTracks(res.tracks);
      if (queue.length === 0) {
        setNotice({ text: '再生できる作品がありませんでした', warn: true });
        return;
      }
      enqueue(queue);
      setNotice(
        res.truncated
          ? { text: `上限の ${res.limit} トラックまで追加しました`, warn: true }
          : { text: 'キューに追加しました', warn: false }
      );
    } catch (e) {
      logger.error('SelectionQueueButton', 'キューへの追加に失敗しました', e);
      setNotice({ text: 'キューに追加できませんでした', warn: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className='flex shrink-0 items-center gap-2'>
      {notice && (
        <span
          data-testid='selection-queue-notice'
          className={`truncate text-xs ${notice.warn ? 'text-warning' : 'text-muted-foreground'}`}
        >
          {notice.text}
        </span>
      )}
      <Button
        variant='outline'
        size='sm'
        aria-label='キューに追加'
        disabled={busy}
        className='gap-1.5'
        onClick={() => void handleClick()}
      >
        <ListPlus size={14} />
        <span className='hidden sm:inline'>キューに追加</span>
      </Button>
    </span>
  );
}
