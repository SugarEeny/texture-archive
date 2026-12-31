import { RecordIdButton } from './RecordIdButton';

interface Props {
  title: string;
  /** 編集中のレコードの ID。追加のダイアログには無いので渡さない */
  recordId?: string | number;
}

/**
 * マスタの追加・編集ダイアログの見出し。編集では右端に ID を出す。
 * ID を出すダイアログは、`UnifiedModal` の `onOpenAutoFocus` に `skipRecordIdOnOpen` を渡す
 */
export function MasterDialogHeading({ title, recordId }: Props) {
  return (
    <div className='relative mb-4 flex items-start justify-between gap-3'>
      <h2 className='min-w-0 text-lg font-semibold'>{title}</h2>
      {recordId !== undefined && <RecordIdButton recordId={recordId} />}
    </div>
  );
}
