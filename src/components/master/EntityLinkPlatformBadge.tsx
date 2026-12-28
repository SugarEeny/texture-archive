import { useState } from 'react';
import { ChevronDown, CircleHelp } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { entityIconUrl } from '@/utils/entityIconUrl';
import type { LinkRowPlatform } from '@/utils/entityLinkRows';

interface Props {
  /** 現在紐付いているプラットフォーム。null は未判定（自動判定でも解決できていない） */
  platform: LinkRowPlatform | null;
  platforms: LinkRowPlatform[];
  /** null を渡すと「自動判定」（= platformId を外す）に戻す */
  onSelect: (platform: LinkRowPlatform | null) => void;
  /** 配置・幅（grid 内の位置は呼び出し側が決める） */
  className?: string;
}

/** アイコンは装飾なので alt は空。読み込めなければ汎用アイコンへ差し替えて枠をずらさない */
function PlatformIcon({ platform }: { platform: LinkRowPlatform | null }) {
  const [failed, setFailed] = useState(false);

  const src = platform ? entityIconUrl('platforms', platform.id, platform.iconPath) : null;
  if (!src || failed) {
    return <CircleHelp className='size-3.5 shrink-0 text-muted-foreground' aria-hidden='true' />;
  }
  return (
    <img
      src={src}
      alt=''
      className='size-3.5 shrink-0 rounded-sm object-contain'
      onError={() => setFailed(true)}
    />
  );
}

/**
 * リンク行の先頭に出すプラットフォームのバッジ兼セレクタ。
 *
 * 表示はサーバーの解決結果そのままで、**フロントではドメイン解決を行わない**。
 * 手動で選ぶと即座にそのプラットフォームを表示し、「自動判定」で未判定へ戻す。
 */
export function EntityLinkPlatformBadge({ platform, platforms, onSelect, className }: Props) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label='プラットフォームを選択'
        className={cn(
          'flex h-8 min-w-0 items-center gap-1 rounded-lg bg-muted px-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent',
          className
        )}
      >
        <PlatformIcon platform={platform} />
        <span className='flex-1 truncate text-left'>{platform?.name ?? '未判定'}</span>
        <ChevronDown className='size-3 shrink-0' aria-hidden='true' />
      </DropdownMenuTrigger>
      {/* UnifiedModal のカード（z-[70]）より手前に開かないと見えない */}
      <DropdownMenuContent align='start' className='z-[80] max-h-64 overflow-y-auto'>
        <DropdownMenuItem onSelect={() => onSelect(null)}>
          <CircleHelp aria-hidden='true' />
          自動判定
        </DropdownMenuItem>
        {platforms.map((p) => (
          <DropdownMenuItem key={p.id} onSelect={() => onSelect(p)}>
            <PlatformIcon platform={p} />
            {p.name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
