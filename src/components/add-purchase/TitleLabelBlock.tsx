import type { ReactNode } from 'react';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { TitleLabelActions } from './TitleLabelActions';
import { MODIFIED_INPUT } from '../common/modifiedStyles';

interface FormApi {
  title: string;
  setTitle: (v: string) => void;
  formErrors: Record<string, string>;
  setFormErrors: (
    updater: Record<string, string> | ((prev: Record<string, string>) => Record<string, string>)
  ) => void;
}

interface Props {
  form: FormApi;
  isModified?: boolean;
  onReset?: () => void;
  mainFileName?: string;
  /**
   * タイトル欄の下に差し込む要素。引き継ぎ候補カードの置き場所。
   *
   * 型を `ReactNode` にしているのは、この部品が追加3画面と編集3画面の計6画面で共有される
   * 素の入力欄だから。引き継ぎ機能の型やロジックをここに持ち込まず、追加側のページだけが
   * 中身を渡す（編集側は undefined のままなので何も出ない）。
   */
  carryoverSlot?: ReactNode;
}

export function TitleLabelBlock({ form, isModified, onReset, mainFileName, carryoverSlot }: Props) {
  const clearTitleError = () => form.setFormErrors((prev) => ({ ...prev, title: '' }));

  return (
    <div className='space-y-1.5' id='field-title'>
      <div className='flex items-center gap-1.5'>
        <Label>
          タイトル <span className='text-destructive'>*</span>
        </Label>
        <TitleLabelActions
          isModified={isModified}
          onReset={onReset}
          mainFileName={mainFileName}
          onUseFileName={form.setTitle}
        />
      </div>
      <Input
        value={form.title}
        onChange={(e) => {
          form.setTitle(e.target.value);
          if (form.formErrors.title) clearTitleError();
        }}
        placeholder='作品タイトルを入力'
        className={cn(form.formErrors.title && 'border-destructive', isModified && MODIFIED_INPUT)}
      />
      {form.formErrors.title && <p className='text-xs text-destructive'>{form.formErrors.title}</p>}
      {carryoverSlot}
    </div>
  );
}
