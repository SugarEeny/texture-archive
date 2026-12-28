/**
 * 「すべてのレイヤー」（`ViewerLayerTree` / `ViewerLayerSheet`）の1行。グループはサムネの代わりに
 * 空の枠＋開閉のシェブロンを持ち、レイヤーは `ViewerLayerThumb` の実サムネ（4px角）を持つ。
 * 目のアイコンで `onToggleVisible(id)`（renderable:false は無効表示で押せない）。
 * 非表示は EyeOff と muted の文字にする。合成待ち（pending）は小さなスピナー。
 * `memo` + `content-visibility:auto`（200行規模の一覧に備える。`.claude/rules/react-performance.md`）
 *
 * `size`（既定 'md' = PC）で寸法一式を切り替える（'sm' = SP の `ViewerLayerSheet` 用）。
 * 'md' は元の数値のまま（行36px・子+24px・サムネ20・目16）、
 * 'sm' は行38px・子+26px（左42px）・サムネ22・目17・文字14px（キャンバス `SP-Light-Tree` 準拠）
 */
import { memo } from 'react';
import { ChevronDown, ChevronRight, Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import { ViewerLayerThumb } from './ViewerLayerThumb';
import {
  FLOATING_ICON,
  FLOATING_TEXT_STRONG,
  FLOATING_TEXT_MUTED,
  FLOATING_HOVER,
  FLOATING_INSET,
  FLOATING_DIVIDER
} from '../floatingMenuStyles';
import type { PsdLayerNodeDto } from '../../../types/psdLayers';

interface ThumbContext {
  contentId: number;
  page: number;
  stamp: string;
  columns: number;
}

type RowSize = 'md' | 'sm';

interface SizeConfig {
  rowHeightClass: string;
  /** Tailwind の任意値クラスは動的な文字列補間では JIT に検出されないため、
   * サイズごとに完全なリテラル文字列で持つ（両方の文字列がソースに静的に現れる） */
  containClass: string;
  indentBase: number;
  indentStep: number;
  thumbSize: number;
  eyeClass: string;
  textClass: string;
}

const SIZE_CONFIG: Record<RowSize, SizeConfig> = {
  md: {
    rowHeightClass: 'h-9',
    containClass: '[contain-intrinsic-size:auto_36px]',
    indentBase: 16,
    indentStep: 24,
    thumbSize: 20,
    eyeClass: 'size-4',
    textClass: 'text-[13px]'
  },
  sm: {
    rowHeightClass: 'h-[38px]',
    containClass: '[contain-intrinsic-size:auto_38px]',
    indentBase: 16,
    indentStep: 26,
    thumbSize: 22,
    eyeClass: 'size-[17px]',
    textClass: 'text-[14px]'
  }
};

interface Props {
  node: PsdLayerNodeDto;
  /** 第1階層=0。子は1段ごとに indentStep ずつ深くなる（既定 'md' は 16 + depth*24） */
  depth: number;
  isOpen: boolean;
  onToggleOpen: (id: number) => void;
  /** isEffectivelyVisible の結果 */
  visible: boolean;
  pending: boolean;
  onToggleVisible: (id: number) => void;
  /** 第1階層でグループの並びの後に単独レイヤーが続く境目に立てる区切り線 */
  showDivider: boolean;
  thumb: ThumbContext;
  /** 'md'=PC（既定）/ 'sm'=SP（ViewerLayerSheet） */
  size?: RowSize;
}

export const ViewerLayerTreeRow = memo(function ViewerLayerTreeRow({
  node,
  depth,
  isOpen,
  onToggleOpen,
  visible,
  pending,
  onToggleVisible,
  showDivider,
  thumb,
  size = 'md'
}: Props) {
  const isGroup = node.kind === 'group';
  const disabled = !node.renderable;
  const cfg = SIZE_CONFIG[size];

  return (
    <div className={cn('[content-visibility:auto]', cfg.containClass)}>
      {showDivider && <div className={cn('my-1 border-t', FLOATING_DIVIDER)} />}
      <div
        className={cn('flex items-center gap-2', cfg.rowHeightClass)}
        style={{ paddingLeft: cfg.indentBase + depth * cfg.indentStep }}
      >
        {isGroup && (
          <button
            type='button'
            onClick={() => onToggleOpen(node.id)}
            aria-label={isOpen ? `${node.name} を閉じる` : `${node.name} を開く`}
            aria-expanded={isOpen}
            className={cn(
              'flex size-4 shrink-0 items-center justify-center rounded-sm',
              FLOATING_ICON,
              FLOATING_HOVER
            )}
          >
            {isOpen ? <ChevronDown className='size-4' /> : <ChevronRight className='size-4' />}
          </button>
        )}
        {isGroup ? (
          <div
            className={cn('shrink-0 rounded-sm', FLOATING_INSET)}
            style={{ width: cfg.thumbSize, height: cfg.thumbSize }}
          />
        ) : (
          <ViewerLayerThumb
            contentId={thumb.contentId}
            page={thumb.page}
            stamp={thumb.stamp}
            thumb={node.thumb}
            columns={thumb.columns}
            size={cfg.thumbSize}
            alt={node.name}
            className='shrink-0'
          />
        )}
        <button
          type='button'
          disabled={disabled}
          onClick={() => onToggleVisible(node.id)}
          aria-pressed={visible}
          aria-label={`${node.name} の表示を切り替える`}
          className={cn(
            'flex shrink-0 items-center justify-center rounded-sm',
            cfg.eyeClass,
            disabled ? 'cursor-not-allowed opacity-45' : FLOATING_HOVER
          )}
        >
          {visible ? (
            <Eye className={cn(cfg.eyeClass, FLOATING_ICON)} />
          ) : (
            <EyeOff className={cn(cfg.eyeClass, FLOATING_TEXT_MUTED)} />
          )}
        </button>
        {pending && <BrandSpinner size={12} />}
        <span
          className={cn(
            'min-w-0 truncate',
            cfg.textClass,
            isGroup && 'font-semibold',
            visible ? FLOATING_TEXT_STRONG : FLOATING_TEXT_MUTED
          )}
        >
          {node.name}
        </span>
      </div>
    </div>
  );
});
