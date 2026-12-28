import { useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useLicenseIndex } from '@/hooks/useLicenses';
import type { LicenseEntry } from '@/types/licenses';
import { APP_COPYRIGHT, APP_LICENSE, APP_SOURCE_URL, formatAppVersion } from '@/utils/appInfo';
import { ExternalTextLink } from './ExternalTextLink';
import { LicenseDetail } from './LicenseDetail';
import { LicenseModalFrame } from './LicenseModalFrame';
import { SoftwareModal } from './SoftwareModal';

type OpenModal = 'app-license' | 'software' | null;

/** 設定「このアプリについて」。版・ソースの場所・ライセンスと、使っているソフトウェアの入口 */
export function AboutPanel() {
  const licenses = useLicenseIndex();
  const [openModal, setOpenModal] = useState<OpenModal>(null);
  const close = () => setOpenModal(null);
  const index = licenses.status === 'ready' ? licenses.value : null;
  const app = useMemo<LicenseEntry | null>(
    () =>
      index && {
        name: 'TextureArchive',
        version: null,
        license: APP_LICENSE,
        url: APP_SOURCE_URL,
        textId: index.appTextId
      },
    [index]
  );
  const softwareSummary = index
    ? `同梱 ${index.bundled.length} 件・npm パッケージ ${index.packages.length.toLocaleString()} 件`
    : licenses.status === 'error'
      ? '一覧を読み込めませんでした'
      : '読み込み中…';

  return (
    <div className='space-y-6 text-sm'>
      <div data-setting='バージョン' className='flex items-center gap-3'>
        <img src='/icons/icon.svg' alt='' className='size-12 shrink-0' />
        <div>
          <div className='text-base font-semibold'>TextureArchive</div>
          <div className='text-xs text-muted-foreground'>{formatAppVersion()}</div>
        </div>
      </div>

      <div className='divide-y divide-border rounded-lg border border-border'>
        <div data-setting='ソースコード' className='space-y-1 p-3'>
          <div className='text-xs text-muted-foreground'>ソースコード</div>
          <ExternalTextLink href={APP_SOURCE_URL}>{APP_SOURCE_URL}</ExternalTextLink>
        </div>
        <div data-setting='ライセンス' className='space-y-1 p-3'>
          <div className='text-xs text-muted-foreground'>ライセンス</div>
          <div className='flex items-center justify-between gap-3'>
            <span className='font-medium'>{APP_LICENSE}</span>
            <button
              type='button'
              disabled={!app}
              onClick={() => setOpenModal('app-license')}
              className='shrink-0 text-primary hover:underline disabled:opacity-50'
            >
              全文を読む
            </button>
          </div>
          <div className='text-xs text-muted-foreground'>
            ロゴと名前はこのライセンスの対象外です
          </div>
        </div>
      </div>

      <button
        type='button'
        data-setting='使っているソフトウェア'
        disabled={!index}
        onClick={() => setOpenModal('software')}
        className='flex w-full items-center gap-3 rounded-lg border border-border p-3 text-left hover:bg-accent disabled:pointer-events-none'
      >
        <span className='min-w-0 flex-1'>
          <span className='block font-medium'>使っているソフトウェア</span>
          <span className='block text-xs text-muted-foreground'>{softwareSummary}</span>
        </span>
        <ChevronRight className='size-4 shrink-0 text-muted-foreground' aria-hidden />
      </button>

      <div className='space-y-1 text-xs text-muted-foreground'>
        <p>このソフトウェアは無保証です。</p>
        <p>{APP_COPYRIGHT}</p>
      </div>

      {app && (
        <LicenseModalFrame title='ライセンス' open={openModal === 'app-license'} onClose={close}>
          <LicenseDetail entry={app} />
        </LicenseModalFrame>
      )}
      {index && <SoftwareModal index={index} open={openModal === 'software'} onClose={close} />}
    </div>
  );
}
