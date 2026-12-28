import type { ReactNode } from 'react';

/**
 * 追加 / 編集ページの右パネルの外枠。
 * PC はカード（面・影・角丸）。シェル(@container/shell)が 700px 未満のときはカードをやめる。
 * スマホで画面の縁まで広げるのはシェルの外側の余白を外す側（FLUSH_PX_5_FORM_SHELL）の仕事で、
 * ここでは外へはみ出さない（負の margin は外側の overflow-hidden に切り取られる）。
 */
export function FormPanel({ children, flushTop }: { children: ReactNode; flushTop?: boolean }) {
  // flushTop: 上に全幅のタブ行がある画面。上の余白はタブ行との間隔（12px）が持つので消す
  const vertical = flushTop
    ? 'mt-0 mb-5 max-h-[calc(100%-1.25rem)]'
    : 'my-5 max-h-[calc(100%-2.5rem)]';
  return (
    <div
      className={`self-start flex-1 flex flex-col mx-2 ${vertical} overflow-hidden bg-card rounded-xl shadow-overlay @max-[700px]/shell:bg-transparent @max-[700px]/shell:rounded-none @max-[700px]/shell:shadow-none @max-[700px]/shell:mx-0 @max-[700px]/shell:my-0 @max-[700px]/shell:max-h-full`}
    >
      <div className='flex-1 overflow-y-auto px-1 @max-[700px]/shell:px-0 flex flex-col pb-0'>
        {children}
      </div>
    </div>
  );
}
