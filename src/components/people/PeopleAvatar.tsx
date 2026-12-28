import { cn } from '@/lib/utils';
import { entityIconUrl } from '@/utils/entityIconUrl';
import type { EntityIconKind } from '@/utils/entityIconUrl';

interface PeopleAvatarProps {
  kind: 'creator' | 'publisher' | 'series' | 'platform';
  id: number;
  name: string;
  /** creator / publisher のアイコン。series はアイコンの概念を持たないため未指定 */
  iconPath?: string | null;
  /**
   * 表示する画像 URL の直接指定。`kind` + `iconPath` からの導出 URL より優先する。
   * シリーズのように `iconPath` の概念を持たないエンティティが、
   * 所属作品のサムネを代表画像として渡すための口。
   */
  imageUrl?: string | null;
  className?: string;
}

/**
 * クリエイター / パブリッシャー / シリーズのアイコン表示。imageUrl があればそれを、
 * 無く iconPath があれば `entityIconUrl`（`/api/media/{kind}s/:id/icon?v=…`）を、どちらも無ければ名前の頭文字を表示する。
 * series はアイコンの概念を持たないので iconPath があっても使わない（`imageUrl` で渡す）。
 * サイズ・角丸は呼び出し側が className で指定する。
 * MasterCreatorsPage の CreatorIcon と SuggestionPeopleSection の InitialAvatar の重複を統合。
 */
// series は対象外（サーバに series のアイコン配信は無い）
const ICON_KIND: Partial<Record<PeopleAvatarProps['kind'], EntityIconKind>> = {
  creator: 'creators',
  publisher: 'publishers',
  platform: 'platforms'
};

export function PeopleAvatar({ kind, id, name, iconPath, imageUrl, className }: PeopleAvatarProps) {
  const base =
    'shrink-0 overflow-hidden flex items-center justify-center bg-muted text-muted-foreground/70 font-bold select-none';

  const iconKind = ICON_KIND[kind];
  const src = imageUrl ?? (iconKind ? entityIconUrl(iconKind, id, iconPath) : null);

  if (src) {
    return (
      <div className={cn(base, className)}>
        <img src={src} alt={name} className='h-full w-full object-cover' />
      </div>
    );
  }

  return <div className={cn(base, className)}>{name.charAt(0)}</div>;
}
