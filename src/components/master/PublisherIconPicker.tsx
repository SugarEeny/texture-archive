import { useRef, useState } from 'react';
import { X, Building2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface Props {
  currentIconUrl?: string | null;
  onFileSelect: (file: File | null) => void;
}

export function PublisherIconPicker({ currentIconUrl, onFileSelect }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const displayUrl = previewUrl ?? currentIconUrl ?? null;

  function applyFile(file: File) {
    setPreviewUrl(URL.createObjectURL(file));
    onFileSelect(file);
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    if (file) applyFile(file);
  }

  function handleDragOver(e: React.DragEvent) {
    e.preventDefault();
    setIsDragOver(true);
  }

  function handleDragLeave() {
    setIsDragOver(false);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files[0] ?? null;
    if (file) applyFile(file);
  }

  function handleClear() {
    setPreviewUrl(null);
    if (inputRef.current) inputRef.current.value = '';
    onFileSelect(null);
  }

  return (
    <div className='flex items-center gap-3'>
      <div
        data-testid='icon-drop-zone'
        className={cn(
          'w-16 h-16 rounded-lg border bg-muted flex items-center justify-center overflow-hidden cursor-pointer shrink-0 transition-colors',
          isDragOver ? 'border-primary border-2' : 'border-border'
        )}
        onClick={() => inputRef.current?.click()}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {displayUrl ? (
          <img src={displayUrl} alt='publisher icon' className='w-full h-full object-contain' />
        ) : (
          <Building2 size={20} className='text-muted-foreground/40' />
        )}
      </div>
      <div className='flex flex-col gap-1.5'>
        <Button
          type='button'
          variant='outline'
          size='sm'
          aria-label='アイコンを選択'
          onClick={() => inputRef.current?.click()}
        >
          アイコンを選択
        </Button>
        {displayUrl && (
          <Button
            type='button'
            variant='ghost'
            size='sm'
            aria-label='クリア'
            className='text-muted-foreground'
            onClick={handleClear}
          >
            <X size={13} className='mr-1' />
            クリア
          </Button>
        )}
      </div>
      <input
        ref={inputRef}
        type='file'
        accept='image/*'
        className='hidden'
        onChange={handleFileChange}
      />
    </div>
  );
}
