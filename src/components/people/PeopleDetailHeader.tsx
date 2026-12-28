import { useState } from 'react';
import { PeopleDetailIdentity } from './PeopleDetailIdentity';
import type { EntityLink } from '../../services/api';
import { cn } from '@/lib/utils';

interface PeopleDetailHeaderProps {
  kind: 'creator' | 'publisher' | 'series';
  id: number;
  name: string;
  distinguishingText?: string | null;
  /** 別名。補足行の末尾に「別名 …」で出す */
  aliases?: string[];
  /** series はアイコンを持たないため optional */
  iconPath?: string | null;
  totalCount: number;
  /** 外部リンクのチップ。creator / publisher のみ渡す（series はリンクを持たないため省略） */
  links?: EntityLink[];
  isFavorite?: boolean;
  /** 未指定なら星を出さない */
  onToggleFavorite?: (next: boolean) => void;
  /** カバー画像の URL（呼び出し側が組む）。無指定・null ならカバー無しの見た目 */
  coverUrl?: string | null;
  /** 成人向けのとき名前の右に R18 を出す（creator だけが渡す） */
  adult?: boolean;
}

/**
 * クリエイター / パブリッシャー / シリーズ個別ページのヘッダー:
 * カバー（3:1 のバナー）＋アイデンティティ（アバター・名前・補足行・外部リンク・星）。役割チップは作品一覧のツールバー側。
 * 左右の余白はページルート側（CreatorDetailPage / PublisherDetailPage の FLUSH_PX_MASTER）が
 * 一括で持つため、ここでは縦の余白だけを持つ（作品カードと左端を揃えるため）。
 */
export function PeopleDetailHeader({
  kind,
  id,
  name,
  distinguishingText,
  aliases,
  iconPath,
  totalCount,
  links,
  isFavorite,
  onToggleFavorite,
  coverUrl,
  adult
}: PeopleDetailHeaderProps) {
  // 失敗した src を覚えるだけにして、src が変われば自然にカバー有りへ戻る（effect 不要）
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showCover = !!coverUrl && coverUrl !== failedSrc;

  return (
    // 常に @container: アイデンティティの並びがカバーの有無によらず親の幅で切り替わる
    <div className='@container flex flex-col gap-4 py-5'>
      {/* relative: @2xl 以上でアイデンティティがバナー下端の帯として重なる基準 */}
      <div className={cn(showCover && 'relative')}>
        {showCover && (
          <div className='aspect-[3/1] overflow-hidden rounded-xl bg-muted'>
            <img
              src={coverUrl}
              alt=''
              className='h-full w-full object-cover'
              onError={() => setFailedSrc(coverUrl)}
            />
          </div>
        )}
        <PeopleDetailIdentity
          kind={kind}
          id={id}
          name={name}
          distinguishingText={distinguishingText}
          aliases={aliases}
          iconPath={iconPath}
          totalCount={totalCount}
          links={links}
          isFavorite={isFavorite}
          onToggleFavorite={onToggleFavorite}
          hasCover={showCover}
          adult={adult}
        />
      </div>
    </div>
  );
}
