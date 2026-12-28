import { useState } from 'react';
import { ArrowDown, ArrowUp, Pencil, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EntityLinkPlatformBadge } from './EntityLinkPlatformBadge';
import { cn } from '@/lib/utils';
import { isBlankLinkRow, isValidLinkUrl } from '@/utils/entityLinkRows';
import type { LinkRow, LinkRowPlatform } from '@/utils/entityLinkRows';

interface Props {
  row: LinkRow;
  platforms: LinkRowPlatform[];
  canMoveUp: boolean;
  canMoveDown: boolean;
  onUrlChange: (url: string) => void;
  onLabelChange: (label: string) => void;
  onPlatformChange: (platform: LinkRowPlatform | null) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
}

/**
 * リンク1行の編集 UI。普段は URL を貼るだけで終わるので、
 * ラベルは「ラベルを編集」で開いたときだけ入力させる（展開の状態はこの行だけの UI 状態）。
 */
export function EntityLinkRowEditor({
  row,
  platforms,
  canMoveUp,
  canMoveDown,
  onUrlChange,
  onLabelChange,
  onPlatformChange,
  onMove,
  onRemove
}: Props) {
  const [isLabelOpen, setIsLabelOpen] = useState(row.label !== '');
  const isUrlInvalid = !isBlankLinkRow(row) && !isValidLinkUrl(row.url);

  return (
    // 狭いとき: 1 段目 = バッジ + 操作、2 段目 = URL、3 段目 = ラベル / エラー。
    // 広いとき: 1 行（バッジ 8rem | URL | 操作）。DOM 順はバッジ → URL → 操作のまま、配置は grid で組む
    <li className='grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-1.5 @max-lg:border-b @max-lg:border-border @max-lg:pb-3 @lg:grid-cols-[8rem_minmax(0,1fr)_auto]'>
      <EntityLinkPlatformBadge
        platform={row.platform}
        platforms={platforms}
        onSelect={onPlatformChange}
        className='col-start-1 row-start-1 justify-self-start @lg:w-32 @lg:justify-self-stretch'
      />
      <Input
        aria-label='リンクURL'
        aria-invalid={isUrlInvalid}
        value={row.url}
        onChange={(e) => onUrlChange(e.target.value)}
        placeholder='https://example.com/...'
        className={cn(
          'col-span-2 row-start-2 h-8 min-w-0 text-sm @lg:col-span-1 @lg:col-start-2 @lg:row-start-1',
          isUrlInvalid && 'border-destructive'
        )}
      />
      <div className='col-start-2 row-start-1 flex items-center gap-1 justify-self-end @lg:col-start-3'>
        <Button
          variant='ghost'
          size='icon-xs'
          aria-label='ラベルを編集'
          aria-expanded={isLabelOpen}
          onClick={() => setIsLabelOpen((v) => !v)}
        >
          <Pencil />
        </Button>
        <Button
          variant='ghost'
          size='icon-xs'
          aria-label='上へ移動'
          disabled={!canMoveUp}
          onClick={() => onMove(-1)}
        >
          <ArrowUp />
        </Button>
        <Button
          variant='ghost'
          size='icon-xs'
          aria-label='下へ移動'
          disabled={!canMoveDown}
          onClick={() => onMove(1)}
        >
          <ArrowDown />
        </Button>
        <Button variant='ghost' size='icon-xs' aria-label='削除' onClick={onRemove}>
          <X />
        </Button>
      </div>
      {isLabelOpen && (
        <Input
          aria-label='リンクのラベル'
          value={row.label}
          onChange={(e) => onLabelChange(e.target.value)}
          placeholder='表示名（未入力ならプラットフォーム名）'
          className='col-span-2 h-8 text-sm @lg:col-span-2 @lg:col-start-2'
        />
      )}
      {isUrlInvalid && (
        <p
          role='alert'
          className='col-span-2 text-xs text-destructive @lg:col-span-2 @lg:col-start-2'
        >
          http(s) の URL を入力してください
        </p>
      )}
    </li>
  );
}
