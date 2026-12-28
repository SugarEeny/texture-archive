import { RotateCcw } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { MODIFIED_INPUT } from '../common/modifiedStyles';

interface FormApi {
  description: string;
  setDescription: (v: string) => void;
}

interface Props {
  form: FormApi;
  modifiedFields?: Set<string>;
  onResetField?: (field: string) => void;
}

/** 作品の紹介文（Markdown）。基本情報の末尾に 1 つだけ置く（バリアントには出さない） */
export function DescriptionField({ form, modifiedFields, onResetField }: Props) {
  const modified = modifiedFields?.has('description');
  return (
    <div className='space-y-1.5'>
      <div className='flex items-center gap-1.5'>
        <Label htmlFor='field-description'>紹介文</Label>
        {modified && onResetField && (
          <button
            type='button'
            aria-label='紹介文をリセット'
            onClick={() => onResetField('description')}
            className='text-muted-foreground hover:text-foreground'
          >
            <RotateCcw size={11} />
          </button>
        )}
      </div>
      <Textarea
        id='field-description'
        rows={5}
        value={form.description}
        onChange={(e) => form.setDescription(e.target.value)}
        placeholder='Markdown で書けます'
        className={cn('resize-y', modified && MODIFIED_INPUT)}
      />
    </div>
  );
}
