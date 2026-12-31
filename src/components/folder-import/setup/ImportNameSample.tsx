import { useLoaded } from '@/hooks/folderImport/useLoaded';
import { api } from '@/services/api';
import type { FolderImportSampleRow, FolderImportSettings } from '@/types/folderImport';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import { Eyebrow } from '../Eyebrow';

const CELL = 'truncate py-1.5 pr-4 align-top';

function unitLabel({ blocked, unitName, unitFileCount }: FolderImportSampleRow): string {
  if (blocked !== null) return blocked;
  return `${unitName}（${unitFileCount.toLocaleString()} 件）`;
}

/** 実際のファイル名が、いまの設定でどう読まれるかの見本。作品形式を選ぶまでは出さない */
export function ImportNameSample({ settings }: { settings: FolderImportSettings | null }) {
  const { data, isLoading, error } = useLoaded(
    settings === null ? null : JSON.stringify(settings),
    () => (settings === null ? Promise.resolve([]) : api.getFolderImportSample(settings))
  );
  return (
    <section className='flex flex-col gap-2'>
      <Eyebrow>ファイル名の読み方の見本（実際のファイル名から）</Eyebrow>
      {settings === null && (
        <p className='text-xs font-medium text-muted-foreground'>
          作品形式を選ぶと、ここに見本が出ます
        </p>
      )}
      {isLoading && <BrandSpinner size={20} className='text-muted-foreground' />}
      {error !== null && <p className='text-xs font-medium text-destructive'>{error}</p>}
      {data !== null && data.length === 0 && settings !== null && (
        <p className='text-xs font-medium text-muted-foreground'>
          この作品形式で取り込めるファイルが見つかりません
        </p>
      )}
      {data !== null && data.length > 0 && (
        <table className='w-full table-fixed text-left text-xs font-medium'>
          <thead className='text-[11px] text-muted-foreground'>
            <tr className='border-b border-border'>
              <th className={CELL}>ファイル名</th>
              <th className={`w-28 ${CELL}`}>ID</th>
              <th className={`w-20 ${CELL} max-sm:hidden`}>ページ番号</th>
              <th className={`w-48 ${CELL} max-sm:w-28`}>まとまり</th>
            </tr>
          </thead>
          <tbody>
            {data.map((row, index) => (
              <tr key={`${index}:${row.name}`} className='border-b border-border'>
                <td className={CELL} title={row.name}>
                  {row.name}
                </td>
                <td className={CELL}>{row.externalId ?? '読み取れません'}</td>
                <td className={`${CELL} tabular-nums max-sm:hidden`}>{row.page ?? 'なし'}</td>
                <td className={CELL} title={unitLabel(row)}>
                  {unitLabel(row)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
