import type { ComponentProps, ReactNode } from 'react';
import { ChevronDown, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

interface NavRootButtonProps extends Omit<ComponentProps<'button'>, 'type' | 'children'> {
  icon: LucideIcon;
  label: string;
  /** 現在地として強調する */
  highlighted?: boolean;
  /** 行の右側に置くもの（開閉の矢印・未処理の点） */
  trailing?: ReactNode;
}

/** ナビの一番上の階層の行 */
export function NavRootButton({
  icon: Icon,
  label,
  highlighted,
  trailing,
  className,
  ...props
}: NavRootButtonProps) {
  return (
    <button
      type='button'
      className={cn(
        'mx-2 mt-2 flex w-[calc(100%-1rem)] items-center gap-3 rounded-xl px-3 py-2.5 text-left text-base font-medium transition-colors',
        highlighted
          ? 'bg-primary-soft text-primary'
          : 'text-foreground/80 hover:bg-accent hover:text-accent-foreground',
        className
      )}
      {...props}
    >
      <Icon size={18} className='shrink-0' />
      <span className='truncate'>{label}</span>
      {trailing}
    </button>
  );
}

interface NavAccordionProps {
  panelId: string;
  icon: LucideIcon;
  label: string;
  open: boolean;
  highlighted?: boolean;
  /** 見出しに未処理の点を出す */
  indicator?: boolean;
  onToggle: () => void;
  children: ReactNode;
}

/**
 * 見出しを押すと開閉するナビ（サイドバーと設定画面で共用）。
 *
 * 高さは `grid-rows-[1fr] ⇄ [0fr]` でアニメーションする。中身の高さを固定しないので、
 * 項目が増減しても勝手に追従する。畳んでもアンマウントはしない（アニメーションのため）。
 */
export function NavAccordion({
  panelId,
  icon,
  label,
  open,
  highlighted,
  indicator,
  onToggle,
  children
}: NavAccordionProps) {
  return (
    <>
      <NavRootButton
        icon={icon}
        label={label}
        highlighted={highlighted}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        trailing={
          <>
            {indicator && (
              <span className='ml-auto size-2.5 shrink-0 rounded-full bg-primary'>
                <span className='sr-only'>未処理あり</span>
              </span>
            )}
            <ChevronDown
              size={16}
              aria-hidden
              className={cn(
                'shrink-0 transition-transform duration-200',
                !indicator && 'ml-auto',
                highlighted ? 'text-primary' : 'text-muted-foreground',
                !open && '-rotate-90'
              )}
            />
          </>
        }
      />
      <div
        id={panelId}
        // 高さ 0 へ畳んだだけでは中の行に Tab で入れてしまう
        inert={!open}
        className={cn(
          'grid transition-all duration-200 ease-in-out',
          open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
        )}
      >
        <div className='overflow-hidden'>
          {/*
           * 縦ガイドラインを見出しのアイコン中心に合わせる:
           *   mx-2(8) + px-3(12) = 20px からアイコン 18px → 中心 29px
           * 線の右（30px）から子行が始まり、子の mx-2(8) + px-3(12) で
           * 中身が 50px = 見出しのテキスト開始位置（20+18+gap-3(12)）と揃う。
           * `--border` 自体が白 10% 相当なので、これ以上薄めると暗所で見えなくなる
           */}
          <div className='ml-[29px] border-l border-border pb-1'>{children}</div>
        </div>
      </div>
    </>
  );
}
