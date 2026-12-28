import { useState } from 'react';
import { ExternalLink, Link2 } from 'lucide-react';
import type { EntityLink } from '../../services/api';
import { cn } from '@/lib/utils';
import { entityIconUrl } from '@/utils/entityIconUrl';

/**
 * default: 通常の面（`bg-muted`）。onArt: 絵・暗い帯の上用（テーマに追従しない固定色）。
 * auto: 親の `@container` が @2xl 以上のときだけ onArt になる（同じ DOM を CSS だけで帯と通常の面に
 * 切り替えるヘッダー用。クラスは完全なリテラルで書く — Tailwind が動的に組んだクラスを拾えないため）
 */
export type EntityLinkChipTone = 'default' | 'onArt' | 'auto';

interface EntityLinkChipsProps {
  links: EntityLink[];
  className?: string;
  tone?: EntityLinkChipTone;
}

const TONE_CLASS: Record<EntityLinkChipTone, { base: string; link: string }> = {
  default: {
    base: 'bg-muted text-muted-foreground',
    link: 'hover:bg-accent hover:text-foreground'
  },
  onArt: {
    base: 'bg-on-art-track text-on-art-fg',
    link: 'hover:bg-on-art-scrim'
  },
  auto: {
    base: 'bg-muted text-muted-foreground @2xl:bg-on-art-track @2xl:text-on-art-fg',
    link: 'hover:bg-accent hover:text-foreground @2xl:hover:bg-on-art-scrim @2xl:hover:text-on-art-fg'
  }
};

/**
 * 見た目は詳細ページの役割チップ（PeopleRoleChips）に合わせる。
 * 面は `bg-muted`（凹み面）で border は持たない — ライト/ダークどちらでも輪郭が硬くならないため。
 */
const CHIP_BASE =
  'inline-flex max-w-[14rem] items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium';

/** ホスト名を取り出す。パースできない文字列（手入力の崩れ等）は URL をそのまま返す */
function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

/** 表示名は label → プラットフォーム名 → ホスト名の順で決める */
function labelOf(link: EntityLink): string {
  return link.label ?? link.platform?.name ?? hostnameOf(link.url);
}

/** サーバー側でも弾いているが、表示側でも http(s) 以外は踏ませない（多層防御） */
function isSafeHref(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

function EntityLinkChip({ link, tone }: { link: EntityLink; tone: EntityLinkChipTone }) {
  const toneClass = TONE_CLASS[tone];
  // 画像が 404 等で欠けても枠は同じ size-4 のまま汎用アイコンへ差し替える（並びをずらさないため）
  const [iconFailed, setIconFailed] = useState(false);
  const label = labelOf(link);
  const platform = link.platform;
  const iconSrc = platform ? entityIconUrl('platforms', platform.id, platform.iconPath) : null;

  const icon =
    iconSrc !== null && !iconFailed ? (
      <img
        src={iconSrc}
        alt=''
        className='size-4 shrink-0 rounded-sm object-contain'
        onError={() => setIconFailed(true)}
      />
    ) : (
      <Link2 className='size-4 shrink-0' aria-hidden='true' />
    );

  const body = (
    <>
      {icon}
      <span className='truncate'>{label}</span>
    </>
  );

  // http(s) でなければリンク化しない（クリックできないテキストとして残す）
  if (!isSafeHref(link.url)) {
    return (
      <span className={cn(CHIP_BASE, toneClass.base)} title={link.url}>
        {body}
      </span>
    );
  }

  return (
    <a
      href={link.url}
      target='_blank'
      rel='noopener noreferrer'
      title={link.url}
      className={cn(CHIP_BASE, toneClass.base, 'transition-colors', toneClass.link)}
    >
      {body}
      <ExternalLink className='size-3 shrink-0' aria-hidden='true' />
    </a>
  );
}

/**
 * クリエイター / パブリッシャーの外部リンクをチップ列で表示する。
 * 並び順はサーバーが返した配列順をそのまま使う（sortOrder の解釈はサーバー側の責務）。
 * リンクが1件も無ければ行ごと描画しない。
 */
export function EntityLinkChips({ links, className, tone = 'default' }: EntityLinkChipsProps) {
  if (links.length === 0) return null;

  return (
    <div className={cn('flex flex-wrap gap-2', className)}>
      {links.map((link) => (
        <EntityLinkChip key={link.id} link={link} tone={tone} />
      ))}
    </div>
  );
}
