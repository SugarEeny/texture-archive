import { useState } from 'react';
import { useBrowserBackDismiss } from '@/hooks/useBrowserBackDismiss';
import { useIsMobileLayout } from '@/hooks/useIsMobileLayout';
import type { LicenseEntry, LicenseIndex } from '@/types/licenses';
import { LicenseDetail } from './LicenseDetail';
import { LicenseModalFrame } from './LicenseModalFrame';
import { SoftwareList } from './SoftwareList';

interface Props {
  index: LicenseIndex;
  open: boolean;
  onClose: () => void;
}

/**
 * 使っているソフトウェアの一覧と、選んだもののライセンス全文。
 * PC は左右 2 列。スマホは一覧 → 全文の 2 段で、ブラウザの戻るも 1 段ずつ戻る。
 */
export function SoftwareModal({ index, open, onClose }: Props) {
  const isMobile = useIsMobileLayout();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<LicenseEntry | null>(null);
  const showList = () => setSelected(null);
  const reading = isMobile && selected !== null;
  // UnifiedModal の段の上に「全文を見ている」段を積む
  useBrowserBackDismiss(open && reading, showList);

  const handleClose = () => {
    setSelected(null);
    setQuery('');
    onClose();
  };

  return (
    <LicenseModalFrame
      title='使っているソフトウェア'
      open={open}
      onClose={handleClose}
      onBack={reading ? showList : undefined}
    >
      <div className='flex min-h-0 flex-1'>
        {/* 全文を見ている間も外さず隠すだけにして、一覧の位置を保つ */}
        <SoftwareList
          index={index}
          query={query}
          onQueryChange={setQuery}
          selected={selected}
          onSelect={setSelected}
          className={reading ? 'hidden' : 'w-full md:w-80 md:shrink-0 md:border-r md:border-border'}
        />
        {selected ? (
          <LicenseDetail entry={selected} />
        ) : (
          <p className='m-auto p-4 text-sm text-muted-foreground max-md:hidden'>
            一覧から選ぶと、ライセンスの全文を表示します
          </p>
        )}
      </div>
    </LicenseModalFrame>
  );
}
