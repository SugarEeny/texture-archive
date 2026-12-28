import { RotateCcw } from 'lucide-react';
import { stripFileExtension } from '@/utils/fileUtils';
import { UseFileNameButton } from './UseFileNameButton';

interface Props {
  isModified?: boolean;
  onReset?: () => void;
  mainFileName?: string;
  onUseFileName: (name: string) => void;
}

export function TitleLabelActions({ isModified, onReset, mainFileName, onUseFileName }: Props) {
  return (
    <>
      {isModified && onReset && (
        <button
          type='button'
          onClick={onReset}
          className='text-muted-foreground hover:text-foreground'
          aria-label='タイトルをリセット'
        >
          <RotateCcw size={11} />
        </button>
      )}
      {mainFileName && (
        <UseFileNameButton onClick={() => onUseFileName(stripFileExtension(mainFileName))} />
      )}
    </>
  );
}
