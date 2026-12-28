import { useId } from 'react';
import { RotateCcw } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import { PublisherIconPicker } from '@/components/master/PublisherIconPicker';
import { SearchableSelect } from './SearchableSelect';
import { cn } from '@/lib/utils';
import type { FieldDef } from './fields';
import type { FieldsStateApi, FieldValue } from './useFieldsState';
import { MODIFIED_BORDER } from '../../common/modifiedStyles';

interface Props {
  field: FieldDef;
  state: FieldsStateApi;
  initialValues?: Record<string, unknown>;
}

export function FieldRenderer({ field, state, initialValues }: Props) {
  const { values, iconValues, setField, setIcon, isDirty, resetField } = state;
  const dirty = isDirty(field.key);
  // ラベルと欄を結ぶ（ラベルを押すと欄に入り、読み上げで欄の名前が伝わる）。アイコン選択は欄ではないので結ばない
  const inputId = useId();

  return (
    <div>
      <div className='flex items-center gap-1.5 mb-1'>
        <Label htmlFor={field.kind === 'iconPicker' ? undefined : inputId}>{field.label}</Label>
        {dirty && field.kind !== 'iconPicker' && (
          <button
            onClick={() => resetField(field.key)}
            className='text-muted-foreground hover:text-foreground'
            aria-label='リセット'
          >
            <RotateCcw size={11} />
          </button>
        )}
      </div>
      {field.kind === 'text' && (
        <Input
          id={inputId}
          value={String(values[field.key] ?? '')}
          onChange={(e) => setField(field.key, e.target.value)}
          placeholder={field.placeholder}
          className={cn(dirty && MODIFIED_BORDER)}
        />
      )}
      {field.kind === 'textarea' && (
        <Textarea
          id={inputId}
          value={String(values[field.key] ?? '')}
          onChange={(e) => setField(field.key, e.target.value)}
          placeholder={field.placeholder}
          rows={field.rows}
          maxLength={field.maxLength}
          className={cn('max-h-60', dirty && MODIFIED_BORDER)}
        />
      )}
      {field.kind === 'password' && (
        <Input
          id={inputId}
          type='password'
          autoComplete='new-password'
          value={String(values[field.key] ?? '')}
          onChange={(e) => setField(field.key, e.target.value)}
          placeholder={field.placeholder}
          className={cn(dirty && MODIFIED_BORDER)}
        />
      )}
      {field.kind === 'number' && (
        <Input
          id={inputId}
          type='number'
          min={field.min}
          value={String(values[field.key] ?? '')}
          onChange={(e) => setField(field.key, e.target.value)}
          placeholder={field.placeholder}
          className={cn(field.widthClass ?? 'w-24', dirty && MODIFIED_BORDER)}
        />
      )}
      {/* カレンダーはブラウザ本体が描くので Portal ではない = z-[80] 規約の対象外 */}
      {field.kind === 'date' && (
        <Input
          id={inputId}
          type='date'
          value={String(values[field.key] ?? '')}
          onChange={(e) => setField(field.key, e.target.value)}
          className={cn(dirty && MODIFIED_BORDER)}
        />
      )}
      {field.kind === 'asyncSelect' && (
        <Select
          value={String(values[field.key] ?? '')}
          onValueChange={(v) => setField(field.key, v as FieldValue)}
        >
          <SelectTrigger id={inputId} className={cn('w-full', dirty && MODIFIED_BORDER)}>
            <SelectValue placeholder={field.placeholder} />
          </SelectTrigger>
          <SelectContent className='z-[80]'>
            {field.options.map((opt) => (
              <SelectItem key={opt.id} value={opt.id.toString()}>
                {opt.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {field.kind === 'select' && (
        <>
          <Select
            value={String(values[field.key] ?? '')}
            onValueChange={(v) => setField(field.key, v as FieldValue)}
            disabled={field.disabledReason !== undefined}
          >
            <SelectTrigger
              id={inputId}
              className={cn(field.widthClass ?? 'w-full', dirty && MODIFIED_BORDER)}
            >
              <SelectValue placeholder={field.placeholder} />
            </SelectTrigger>
            <SelectContent className='z-[80]'>
              {field.options.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {field.disabledReason !== undefined && (
            <p className='mt-1 text-xs text-muted-foreground'>{field.disabledReason}</p>
          )}
        </>
      )}
      {field.kind === 'searchableSelect' && (
        <SearchableSelect
          id={inputId}
          options={field.options}
          value={String(values[field.key] ?? '')}
          onChange={(v) => setField(field.key, v)}
          placeholder={field.placeholder}
          className={cn(dirty && MODIFIED_BORDER)}
        />
      )}
      {field.kind === 'iconPicker' && (
        <PublisherIconPicker
          currentIconUrl={
            !iconValues[field.key]?.removeIcon
              ? field.resolveCurrentIconUrl(initialValues ?? {})
              : null
          }
          onFileSelect={(file) => setIcon(field.key, file)}
        />
      )}
    </div>
  );
}
