import { IMPORT_STEPS, type ImportStepKey } from '@/hooks/folderImport/useImportStepParam';
import { cn } from '@/lib/utils';

const LABELS: Record<ImportStepKey, string> = {
  scan: 'スキャンの設定',
  match: '照合の確認',
  import: '取り込み'
};

interface Props {
  current: ImportStepKey;
  onSelect: (step: ImportStepKey) => void;
}

/** 3 つの段階。どこへでも移れる（途中の内容はサーバーに残っている） */
export function ImportStepNav({ current, onSelect }: Props) {
  return (
    <nav aria-label='取り込みの段階' className='flex gap-1 overflow-x-auto'>
      {IMPORT_STEPS.map((step, index) => (
        <button
          key={step}
          type='button'
          aria-current={step === current ? 'step' : undefined}
          onClick={() => onSelect(step)}
          className={cn(
            'h-9 shrink-0 rounded-lg px-3 text-sm font-medium transition-colors max-lg:h-10',
            step === current
              ? 'bg-primary-soft text-primary'
              : 'text-muted-foreground hover:bg-accent'
          )}
        >
          {index + 1}. {LABELS[step]}
        </button>
      ))}
    </nav>
  );
}
