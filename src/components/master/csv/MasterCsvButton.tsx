import { useCallback, useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import type { MasterCsvKindId } from '@/types/masterCsv';
import { MasterCsvDialog } from './MasterCsvDialog';
import type { MasterCsvSelection } from './MasterCsvExportSection';

interface Props {
  kind: MasterCsvKindId;
  /** 取り込みが成功したときに一覧を取り直す */
  onImported?: () => void | Promise<void>;
  /** 一覧を絞り込んでいるときだけ渡す */
  selection?: MasterCsvSelection;
}

/**
 * マスタ一覧のヘッダーに置く CSV の入り口。
 *
 * 読み込みは admin だけに出す。`/master/tags` は URL 直打ちで role=user も到達できるので、
 * 「押せるのに必ず 403」というボタンを見せない（認可の実体はサーバー側の writeGuard）。
 */
export function MasterCsvButton({ kind, onImported, selection }: Props) {
  const [open, setOpen] = useState(false);
  const { isAdmin } = useAuth();
  const handleOpen = useCallback(() => setOpen(true), []);

  return (
    <>
      <Button
        variant='outline'
        size='sm'
        className='h-9 shrink-0 gap-1.5 border-border bg-card text-sm'
        onClick={handleOpen}
      >
        <FileSpreadsheet size={14} />
        CSV
      </Button>
      {/* open の間だけ中身をマウントする（閉じている間はフックも走らせない） */}
      {open && (
        <MasterCsvDialog
          open
          onOpenChange={setOpen}
          kind={kind}
          selection={selection}
          onImported={onImported}
          canImport={isAdmin}
        />
      )}
    </>
  );
}
