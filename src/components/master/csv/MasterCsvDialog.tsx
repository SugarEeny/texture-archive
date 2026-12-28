import { useCallback, useRef } from 'react';
import { Download, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { UnifiedModal } from '@/components/UnifiedModal';
import { useMasterCsv } from '@/hooks/useMasterCsv';
import type { MasterCsvExportProfile, MasterCsvKindId } from '@/types/masterCsv';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import { MASTER_CSV_VIEWS } from './masterCsvViews';
import { MasterCsvPreviewPanel } from './MasterCsvPreviewPanel';

/**
 * マスタを CSV で往復させるダイアログ。
 *
 * 上段が書き出し、下段が読み込み。**1枚に両方置く**ことで「出して直して戻す」という
 * 手順がそのまま見える。
 *
 * エンティティ1件のフォームではなくファイルの往復なので、`EntityFormDialog`（FieldDef DSL）の
 * 対象外。`TagFormDialog` と同じ独自 UI の例外にあたる。
 */

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: MasterCsvKindId;
  /** 取り込みが成功したときに一覧を取り直す */
  onImported?: () => void | Promise<void>;
  /** 非 admin には読み込みを出さない（サーバー側でも 403 になる） */
  canImport: boolean;
}

const PROFILE_LABELS: Record<MasterCsvExportProfile, string> = {
  excel: 'Excel 用（BOM あり・CRLF）',
  plain: 'その他ツール用（BOM なし・LF）'
};

export function MasterCsvDialog({ open, onOpenChange, kind, onImported, canImport }: Props) {
  const view = MASTER_CSV_VIEWS[kind];
  const s = useMasterCsv(kind, onImported);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      s.selectFile(e.target.files?.[0] ?? null);
      // 同じファイルを直して選び直しても change が発火するようにリセットする
      e.target.value = '';
    },
    [s]
  );
  const openPicker = useCallback(() => inputRef.current?.click(), []);
  const busy = s.status === 'previewing' || s.status === 'applying';

  return (
    <UnifiedModal
      closeOnBrowserBack
      open={open}
      onOpenChange={onOpenChange}
      // 適用中に閉じられると結果が見えなくなる。undo の無い操作なので背景クリックでも閉じない
      closeOnBackdropClick={false}
      className='w-full max-w-2xl max-h-[85vh] overflow-y-auto p-6'
    >
      <div className='flex flex-col gap-5'>
        <div>
          <h2 className='text-lg font-semibold'>{view.label}の CSV</h2>
          <p className='mt-0.5 text-sm text-muted-foreground'>{view.description}</p>
        </div>

        <section className='flex flex-col gap-3 rounded-xl border border-border bg-card p-4'>
          <h3 className='text-sm font-medium'>書き出す</h3>
          <RadioGroup
            value={s.exportProfile}
            onValueChange={(v) => s.setExportProfile(v as MasterCsvExportProfile)}
            className='gap-2'
          >
            {(Object.keys(PROFILE_LABELS) as MasterCsvExportProfile[]).map((profile) => (
              <div key={profile} className='flex items-center gap-2'>
                <RadioGroupItem value={profile} id={`csv-profile-${profile}`} />
                <Label htmlFor={`csv-profile-${profile}`} className='text-sm font-normal'>
                  {PROFILE_LABELS[profile]}
                </Label>
              </div>
            ))}
          </RadioGroup>
          <Button
            variant='outline'
            size='sm'
            className='self-start has-[>[data-slot=brand-spinner]]:px-2.5'
            onClick={s.download}
            disabled={s.downloading}
          >
            {s.downloading ? <BrandSpinner size={16} /> : <Download size={14} />}全{view.label}
            を書き出す
          </Button>
        </section>

        {canImport && (
          <section className='flex flex-col gap-3 rounded-xl border border-border bg-card p-4'>
            <h3 className='text-sm font-medium'>読み込む</h3>
            <div className='flex flex-wrap items-center gap-2'>
              <input
                ref={inputRef}
                type='file'
                accept='.csv,text/csv'
                className='hidden'
                onChange={handleFile}
                data-testid='master-csv-file'
              />
              <Button variant='outline' size='sm' onClick={openPicker} disabled={busy}>
                ファイルを選ぶ
              </Button>
              <span className='text-sm text-muted-foreground'>
                {s.file ? s.file.name : 'ファイルが選ばれていません'}
              </span>
              <Button
                size='sm'
                className='has-[>[data-slot=brand-spinner]]:px-2.5'
                onClick={s.preview}
                disabled={!s.file || busy}
              >
                {s.status === 'previewing' ? <BrandSpinner size={16} /> : <Upload size={14} />}
                下見する
              </Button>
            </div>

            {s.plan && <MasterCsvPreviewPanel plan={s.plan} />}

            <div className='flex items-start gap-2'>
              <Checkbox
                id='csv-backup'
                checked={s.withBackup}
                onCheckedChange={(v) => s.setWithBackup(v === true)}
                disabled={busy}
              />
              <div>
                <Label htmlFor='csv-backup' className='text-sm font-normal'>
                  取り込む前にデータベースをバックアップする
                </Label>
                {!s.withBackup && (
                  <p className='mt-0.5 text-xs text-warning'>
                    元に戻す手段がなくなります。先に書き出して控えを取っておいてください。
                  </p>
                )}
              </div>
            </div>

            <Button
              variant='destructive'
              size='sm'
              className='self-start'
              onClick={s.apply}
              disabled={!s.canApply || busy}
            >
              {s.status === 'applying' && <BrandSpinner size={16} />}
              取り込む
            </Button>

            {s.status === 'applied' && (
              <p className='text-sm text-success'>
                取り込みました。
                {s.plan?.backupFile
                  ? `バックアップ: ${s.plan.backupFile}`
                  : 'バックアップは作成していません。'}
              </p>
            )}
          </section>
        )}

        {s.error && (
          <p className='rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive'>
            {s.error}
          </p>
        )}

        <ul className='list-disc space-y-1 pl-5 text-xs text-muted-foreground'>
          {view.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>

        <div className='flex justify-end'>
          <Button variant='ghost' size='sm' onClick={() => onOpenChange(false)} disabled={busy}>
            閉じる
          </Button>
        </div>
      </div>
    </UnifiedModal>
  );
}
