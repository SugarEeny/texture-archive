import { List } from 'lucide-react';
import { cn } from '../../lib/utils';

/* 年齢区分だけは意味色を当てる。それ以外は種別と同じ中立の scrim。
   overlay（作品画像の上）はテーマに追従させない（docs/design_system.md §1.5）ので、
   r18 の地は --destructive ではなく固定色 --on-art-danger-bg（ダークの --destructive だと白文字が 2.88:1）。
   overlay=false（テーマの面の上）の r18 は、種別と同じ地に destructive の文字で示す —
   destructive の塗りに白文字はダークで 2.9:1 しかなく AA に届かないため（地 secondary なら L 5.16 / D 5.26） */
const MATURITY_COLOR: Record<string, string> = {
  r18: 'bg-on-art-danger-bg text-on-art-fg'
};
const MATURITY_COLOR_ON_SURFACE: Record<string, string> = {
  r18: 'bg-secondary text-destructive'
};
const maturityColor = (id: string, overlay: boolean) =>
  (overlay ? MATURITY_COLOR[id] : MATURITY_COLOR_ON_SURFACE[id]) ??
  'bg-on-art-scrim text-on-art-fg';

/** 種別・トラック数に使う中立の配色 */
const neutralColor = (overlay: boolean) =>
  overlay ? 'bg-on-art-scrim text-on-art-fg' : 'bg-secondary text-secondary-foreground';

/** chip の基底（docs/design_system.md §7.3）。角 4px・11px・高さは行に合わせて padding で作る */
const CHIP_BASE = 'rounded-sm px-1.5 py-0.5 text-[11px] font-bold uppercase leading-none';

interface Props {
  /** 種別バッジ（manga / video 等）。未指定なら出さない */
  contentTypeId?: string;
  /** maturity バッジ。呼び出し側で名前解決済みのものを渡す（未指定なら出さない） */
  maturityId?: string;
  maturityName?: string;
  /** 動画・音声のトラック（ファイル）数。バリアントの件数ではない。未指定なら出さない */
  trackCount?: number;
  /** 配置は呼び出し側の責務（カードはサムネ左上に absolute、リストは情報エリア先頭に static 等）。cn() で合流させる */
  className?: string;
  /** true(既定): 画像上のオーバーレイ表示（任意の写真の上でも視認できるよう bg-black/60 で固定）。
   * false: ページのテーマ配色に乗る表示（bg-secondary）。overlay のままだとダークモードで
   * ページ背景（ほぼ黒）と同化するため、サムネの外に置く ContentRow はこちらを渡す */
  overlay?: boolean;
}

/**
 * 種別 + maturity + トラック数のバッジ。CardThumbnail（サムネ左上のオーバーレイ）と ContentRow（情報エリア先頭）で共用する。
 * 配置クラスを持たないため、必ず呼び出し側が className で位置を指定する。
 */
export function ThumbnailBadges({
  contentTypeId,
  maturityId,
  maturityName,
  trackCount,
  className,
  overlay = true
}: Props) {
  return (
    <div className={cn('flex gap-1', className)}>
      {contentTypeId && (
        <span className={cn(CHIP_BASE, neutralColor(overlay))}>{contentTypeId}</span>
      )}
      {maturityName && (
        <span className={cn(CHIP_BASE, maturityColor(maturityId ?? '', overlay))}>
          {maturityName}
        </span>
      )}
      {trackCount != null && (
        <span
          data-testid='track-count'
          className={cn(CHIP_BASE, neutralColor(overlay), 'flex items-center gap-0.5 tabular-nums')}
        >
          <List size={11} strokeWidth={2.5} aria-hidden />
          {trackCount}
          <span className='sr-only'> トラック</span>
        </span>
      )}
    </div>
  );
}
