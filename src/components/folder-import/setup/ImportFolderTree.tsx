import { useState } from 'react';
import { ChevronRight, Folder, FolderOpen } from 'lucide-react';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import { useLoaded } from '@/hooks/folderImport/useLoaded';
import { cn } from '@/lib/utils';
import { api } from '@/services/api';

interface NodeProps {
  name: string;
  relPath: string;
  depth: number;
  selected: string;
  onSelect: (relPath: string) => void;
  defaultOpen?: boolean;
}

/** 1 段ぶん。中のフォルダは、開いたときに初めて読む（数万のフォルダを一度に読まない） */
function FolderNode({ name, relPath, depth, selected, onSelect, defaultOpen = false }: NodeProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const { data, isLoading, error } = useLoaded(isOpen ? `folder:${relPath}` : null, () =>
    api.getFolderImportFolders(relPath)
  );
  const isSelected = selected === relPath;
  const indent = { paddingLeft: `${depth * 20}px` };
  const Icon = isOpen ? FolderOpen : Folder;

  return (
    <li>
      <div
        style={indent}
        className={cn(
          'flex h-9 items-center rounded-lg max-lg:h-10',
          isSelected ? 'bg-primary-soft text-primary' : 'hover:bg-accent'
        )}
      >
        <button
          type='button'
          aria-label={`${name}の中のフォルダ`}
          aria-expanded={isOpen}
          onClick={() => setIsOpen((open) => !open)}
          className='flex h-full w-8 shrink-0 items-center justify-center'
        >
          <ChevronRight size={16} className={cn('transition-transform', isOpen && 'rotate-90')} />
        </button>
        <button
          type='button'
          aria-pressed={isSelected}
          onClick={() => onSelect(relPath)}
          className='flex h-full min-w-0 flex-1 items-center gap-2 pr-3 text-left text-sm font-medium'
        >
          <Icon size={16} aria-hidden className='shrink-0' />
          <span className='truncate'>{name}</span>
        </button>
      </div>
      {isLoading && (
        <div style={indent} className='py-2'>
          <BrandSpinner size={16} className='ml-9 text-muted-foreground' />
        </div>
      )}
      {error !== null && <p className='px-3 py-2 text-xs text-destructive'>{error}</p>}
      {isOpen && data !== null && data.length > 0 && (
        <ul>
          {data.map((folder) => (
            <FolderNode
              key={folder.relPath}
              {...folder}
              depth={depth + 1}
              selected={selected}
              onSelect={onSelect}
            />
          ))}
        </ul>
      )}
      {isOpen && data !== null && data.length === 0 && (
        <p style={indent} className='py-1 text-xs font-medium text-muted-foreground'>
          <span className='ml-9'>中にフォルダはありません</span>
        </p>
      )}
    </li>
  );
}

interface Props {
  selected: string;
  onSelect: (relPath: string) => void;
}

/** 移行元のフォルダの木。ファイルの数は出さない（数えるだけで走査と同じ時間がかかる） */
export function ImportFolderTree({ selected, onSelect }: Props) {
  return (
    <ul aria-label='移行元フォルダ'>
      <FolderNode
        name='import'
        relPath=''
        depth={0}
        selected={selected}
        onSelect={onSelect}
        defaultOpen
      />
    </ul>
  );
}
