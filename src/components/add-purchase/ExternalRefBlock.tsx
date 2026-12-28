import { RotateCcw } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { MODIFIED_INPUT } from '../common/modifiedStyles';

interface FormApi {
  externalId: string;
  setExternalId: (v: string) => void;
  url: string;
  setUrl: (v: string) => void;
}

interface Props {
  form: FormApi;
  modifiedFields?: Set<string>;
  onResetField?: (field: string) => void;
}

const MODIFIED_INPUT_CLASS = MODIFIED_INPUT;

/**
 * 外部サービス上の作品ID と商品ページ URL。将来のエクスポート・API 連携のために
 * 保持するだけの項目で、入力値の突き合わせや URL の到達性検証はしていない。
 */
export function ExternalRefBlock({ form, modifiedFields, onResetField }: Props) {
  const mod = (f: string) => modifiedFields?.has(f);
  const reset = (f: string) => onResetField?.(f);

  const fields = [
    {
      key: 'externalId',
      label: '外部作品ID',
      placeholder: '例: AB123456',
      value: form.externalId,
      onChange: form.setExternalId
    },
    {
      key: 'url',
      label: '商品ページ URL',
      placeholder: 'https://...',
      value: form.url,
      onChange: form.setUrl
    }
  ];

  return (
    <div className='grid grid-cols-1 gap-4 @[400px]:grid-cols-2'>
      {fields.map((f) => (
        <div key={f.key} className='space-y-1.5'>
          <div className='flex items-center gap-1.5'>
            <Label htmlFor={`field-${f.key}`}>{f.label}</Label>
            {mod(f.key) && onResetField && (
              <button
                type='button'
                aria-label={`${f.label}をリセット`}
                onClick={() => reset(f.key)}
                className='text-muted-foreground hover:text-foreground'
              >
                <RotateCcw size={11} />
              </button>
            )}
          </div>
          {/* type='url' にするとブラウザのネイティブ検証が先に走り、部分 URL のまま保存できなくなる */}
          <Input
            id={`field-${f.key}`}
            type='text'
            inputMode='url'
            value={f.value}
            onChange={(e) => f.onChange(e.target.value)}
            placeholder={f.placeholder}
            className={cn(mod(f.key) && MODIFIED_INPUT_CLASS)}
          />
        </div>
      ))}
    </div>
  );
}
