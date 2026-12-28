import type { ReactNode } from 'react';

/**
 * フィルタータブのグループ 1 つ分（所蔵 / 作品の属性 など）。
 * 見出しは eyebrow 型。2 つ目以降は上に区切り線と余白を持つ（先頭だけ付けない）。
 * 見出しは sticky にしない（グループ見出しが追従すると項目見出しと重なって読みにくいため廃止）。
 */
export function ControlGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className='border-t border-border pt-6 first:border-t-0 first:pt-0 [&:not(:first-child)]:mt-6'>
      <h3 className='mb-3 text-[11px] leading-[14px] font-bold tracking-[0.08em] uppercase text-muted-foreground'>
        {title}
      </h3>
      <div className='flex flex-col gap-4'>{children}</div>
    </section>
  );
}

/** グループ内の項目 1 つ。左に見出し、右に任意の aside（種別ピル・スイッチなど）。 */
export function ControlField({
  label,
  aside,
  testId,
  children
}: {
  label: string;
  aside?: ReactNode;
  /** テストから項目を名指しするためのフック */
  testId?: string;
  children: ReactNode;
}) {
  return (
    <div data-testid={testId}>
      <div className='mb-2 flex min-h-6 items-center justify-between gap-2'>
        <p className='text-xs leading-4 font-medium text-foreground'>{label}</p>
        {aside}
      </div>
      {children}
    </div>
  );
}
