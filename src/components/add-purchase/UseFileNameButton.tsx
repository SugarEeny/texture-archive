import { ClipboardPaste } from 'lucide-react';

interface Props {
  onClick: () => void;
}

export function UseFileNameButton({ onClick }: Props) {
  return (
    <button
      type='button'
      onClick={onClick}
      className='text-muted-foreground hover:text-foreground'
      aria-label='ファイル名をタイトルに使用'
      title='ファイル名をタイトルに使用'
    >
      <ClipboardPaste size={11} />
    </button>
  );
}
