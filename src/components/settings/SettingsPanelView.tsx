import { useRef } from 'react';
import { ChevronLeft, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSettingsAnchor, type SettingTarget } from '../../hooks/settings/useSettingsAnchor';
import { Button } from '../ui/button';
import type { SettingsView } from './settingsNavigation';

interface Props {
  view: SettingsView;
  /** 検索から来たときの、目立たせる設定 */
  setting: SettingTarget | null;
  /** 同じ項目をもう一度押したときにも移動するための印 */
  jump: string;
  onBack: () => void;
  /** スマホで検索欄（一覧の側にある）へ移る */
  onSearch: () => void;
  className?: string;
}

/** 設定の中身。スマホでは上に「‹ 設定」（一覧へ戻る）を出す */
export function SettingsPanelView({ view, setting, jump, onBack, onSearch, className }: Props) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  useSettingsAnchor(scrollerRef, view, setting, jump);
  const { Panel } = view;
  return (
    <div className={cn('flex min-h-0 min-w-0 flex-1 flex-col', className)}>
      <div className='flex h-11 shrink-0 items-center border-b border-border px-2 md:hidden'>
        <button
          type='button'
          onClick={onBack}
          className='flex h-10 items-center gap-1 rounded-lg px-2 text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground'
        >
          <ChevronLeft className='size-5' aria-hidden />
          設定
        </button>
        <Button
          type='button'
          variant='ghost'
          size='icon'
          aria-label='設定を検索'
          onClick={onSearch}
          className='ml-auto size-10 text-muted-foreground'
        >
          <Search className='size-5' />
        </Button>
      </div>
      <div ref={scrollerRef} className='min-h-0 flex-1 overflow-y-auto overscroll-contain'>
        <div key={view.key} className='space-y-8 px-4 pt-5 pb-6 md:p-6'>
          <div className='space-y-1'>
            {view.eyebrow && (
              <p className='text-[11px] font-bold tracking-[0.08em] text-muted-foreground'>
                {view.eyebrow}
              </p>
            )}
            <h2 className='text-xl font-bold'>{view.title}</h2>
          </div>
          <Panel />
        </div>
      </div>
    </div>
  );
}
