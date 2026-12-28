import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface Props {
  icon: LucideIcon;
  title: string;
  /** 見出しの右に添える短い補足（「3 件 ・ 新規 1」など） */
  caption?: string;
  children?: ReactNode;
}

/** 変更確認の節見出し。eyebrow（11px・太字・字間）+ 14px アイコン + 任意の添え字 */
export function ConfirmSection({ icon: Icon, title, caption, children }: Props) {
  return (
    <section className='flex flex-col'>
      <div
        data-testid='confirm-section-heading'
        className='flex items-center gap-1.5 pt-5 pb-1.5 text-[11px] leading-3.5 font-bold tracking-[0.08em] text-muted-foreground first:pt-0'
      >
        <Icon className='size-3.5' aria-hidden />
        <span>{title}</span>
        {caption && <span className='font-medium tracking-normal'>{caption}</span>}
      </div>
      {children}
    </section>
  );
}
