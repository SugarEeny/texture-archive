import { useState, type ChangeEvent } from 'react';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface Props {
  /** 選んだファイルをそのまま渡す（検査と確認はダイアログ側） */
  onRestore: (file: File) => void;
}

/** 手元の `.db` を選んで復元へ進む。選ぶまでボタンは押せない */
export function RestoreUploadSection({ onRestore }: Props) {
  const [file, setFile] = useState<File | null>(null);

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    setFile(e.target.files?.[0] ?? null);
  };

  return (
    <div className='flex flex-wrap items-center gap-3 px-4 py-4'>
      <input
        type='file'
        accept='.db'
        aria-label='復元するファイル'
        onChange={handleChange}
        className='min-w-0 flex-1 text-sm text-muted-foreground file:mr-3 file:rounded-lg file:border file:border-border file:bg-card file:px-3 file:py-1 file:text-sm file:text-foreground'
      />
      <Button
        variant='outline'
        size='sm'
        className='shrink-0'
        disabled={file === null}
        onClick={() => file && onRestore(file)}
      >
        <RotateCcw size={14} />
        検査して復元
      </Button>
    </div>
  );
}
