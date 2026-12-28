import { Monitor, Server, User, type LucideIcon } from 'lucide-react';

/** 設定の保存先。どこまで効くかを利用者に伝える単位 */
export type SettingScope = 'device' | 'account' | 'server';

const SCOPES: Record<SettingScope, { label: string; icon: LucideIcon }> = {
  device: { label: 'この端末', icon: Monitor },
  account: { label: 'アカウント', icon: User },
  server: { label: 'サーバー全体', icon: Server }
};

/** 設定の保存先を示す札。見出しの横に置く */
export function ScopeTag({ scope }: { scope: SettingScope }) {
  const { label, icon: Icon } = SCOPES[scope];
  return (
    <span className='inline-flex h-[22px] items-center gap-1 rounded-full bg-muted px-2 text-[11px] font-medium whitespace-nowrap text-muted-foreground'>
      <Icon className='size-3.5 shrink-0' aria-hidden />
      {label}
    </span>
  );
}
