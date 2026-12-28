import { UnifiedModal } from '../../UnifiedModal';
import { MetadataImportContent, type MetadataImportContentProps } from './MetadataImportContent';

export interface MetadataImportDialogProps extends MetadataImportContentProps {
  open: boolean;
}

/**
 * 作品形式を確定させ、ファイルから読んだメタデータを項目ごとに選んで取り込むダイアログ。
 * 解析できなかった場合も開く（作品形式や必須項目は聞く必要があるため）。
 * 中身は open のあいだだけマウントして、選択状態を毎回作り直す（stale な既定チェックを避ける）。
 */
export function MetadataImportDialog({ open, ...rest }: MetadataImportDialogProps) {
  return (
    <UnifiedModal open={open} onOpenChange={(next) => !next && rest.onCancel()} className='p-0'>
      {open && <MetadataImportContent {...rest} />}
    </UnifiedModal>
  );
}
