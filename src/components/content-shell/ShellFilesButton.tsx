import { Folder } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** SP のタブ行の右端。ファイルのシート（本体・差分は一覧 + プレビュー、記事は挿入元）を開く */
export function ShellFilesButton({ onClick }: { onClick: () => void }) {
  return (
    <Button type='button' variant='ghost' size='sm' className='px-1.5' onClick={onClick}>
      <Folder className='size-3.5' aria-hidden='true' />
      ファイル
    </Button>
  );
}
