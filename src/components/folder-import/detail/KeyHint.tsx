/** ボタンに添えるキーの名前。タッチ端末の幅では出さない */
export function KeyHint({ children }: { children: string }) {
  return (
    <kbd
      aria-hidden
      className='inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-sm border border-current/40 px-1 font-sans text-[11px] font-medium max-lg:hidden'
    >
      {children}
    </kbd>
  );
}
