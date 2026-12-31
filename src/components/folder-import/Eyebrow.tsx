import type { ReactNode } from 'react';

/** 列や欄の小見出し（design_system 7.4 の eyebrow） */
export function Eyebrow({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p
      id={id}
      className='text-[11px] leading-3.5 font-bold uppercase tracking-[0.08em] text-muted-foreground'
    >
      {children}
    </p>
  );
}
