import { FileSearch } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** タブ行の右端。選択中のスロットで取り込みダイアログを開き直す（開ける時だけ置く） */
export function ShellMetadataButton({ onClick }: { onClick: () => void }) {
  return (
    <Button type='button' variant='ghost' size='sm' onClick={onClick}>
      <FileSearch className='size-4' />
      メタデータを取り込む
    </Button>
  );
}
