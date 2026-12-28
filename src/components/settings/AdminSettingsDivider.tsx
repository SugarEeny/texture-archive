/** 管理者だけに見える、サーバー全体の設定との区切り */
export function AdminSettingsDivider() {
  return (
    <div className='space-y-1 border-t border-border pt-6'>
      <p className='text-[11px] font-bold tracking-[0.08em] text-muted-foreground'>
        サーバー全体の設定
      </p>
      <p className='text-xs text-muted-foreground'>
        管理者だけに表示されます。全ユーザーに効きます。
      </p>
    </div>
  );
}
