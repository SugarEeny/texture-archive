import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { ScopeTag, type SettingScope } from './ScopeTag';

interface Props {
  /** 節の id。画面の移動先に使う（`settings-<id>`） */
  id: string;
  title: string;
  icon: LucideIcon;
  scope: SettingScope;
  description?: ReactNode;
  /** 節そのものが 1 つの設定のとき（中に設定の行を並べない節）。検索は節へ移動する */
  single?: boolean;
  /** 見出しの右端に置く操作（「発行」など） */
  action?: ReactNode;
  children: ReactNode;
}

/**
 * 設定画面の節。設定の行は検索の目印（`data-setting`）を持つ共通の部品で並べる。見出し + 保存先の札 + 補足 + 設定の行。
 * 保存先は札で示すので、行の補足に「この端末に保存されます」などと書かない。
 * 読み込み中・失敗のときも節ごと消さず、中身だけを差し替える（移動先が無くならないように）。
 */
export function SettingsSection({
  id,
  title,
  icon: Icon,
  scope,
  description,
  single,
  action,
  children
}: Props) {
  const headingId = `settings-${id}-heading`;
  return (
    <section
      id={`settings-${id}`}
      data-setting={single ? title : undefined}
      aria-labelledby={headingId}
      className='space-y-3'
    >
      <div className='flex items-start justify-between gap-3'>
        <div className='min-w-0 space-y-1'>
          <div className='flex flex-wrap items-center gap-2'>
            <Icon className='size-4 shrink-0 text-muted-foreground' aria-hidden />
            <h3 id={headingId} className='text-base font-semibold'>
              {title}
            </h3>
            <ScopeTag scope={scope} />
          </div>
          {description && <p className='text-xs text-muted-foreground'>{description}</p>}
        </div>
        {action && <div className='shrink-0'>{action}</div>}
      </div>
      {/* 行の名前は節の見出しより小さくする。名前の部品はビューアーと共用で、あちらは 16px のまま */}
      <div className='space-y-3 text-sm **:data-setting-label:text-sm'>{children}</div>
    </section>
  );
}
