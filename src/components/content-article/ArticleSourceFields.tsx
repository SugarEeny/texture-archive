import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { NativePickerInput } from '../add-purchase/NativePickerInput';
import type { ArticleFormState } from '../../utils/articleForm';

interface Props {
  form: Pick<ArticleFormState, 'sourceUrl' | 'publishedAt'>;
  onChange: <K extends keyof ArticleFormState>(key: K, value: ArticleFormState[K]) => void;
}

/**
 * 記事の出所の 1 行（案 B）。PC は「元 URL」（幅いっぱい）と「公開日時」（180px）を下端そろえで横並び、
 * SP（シェルが 700px 以下）は縦積み。
 *
 * sourceUrl / publishedAt は「**その記事**」を指す値で、作品の url / 発売日とは別物。
 * 買い切りの紹介文のように作品側と同じ値になる場合は空のままにする。
 */
export function ArticleSourceFields({ form, onChange }: Props) {
  const handleSourceUrl = (e: React.ChangeEvent<HTMLInputElement>) =>
    onChange('sourceUrl', e.target.value);
  const handlePublishedAt = (value: string) => onChange('publishedAt', value);

  return (
    <div className='flex items-end gap-3 @max-[700px]/shell:flex-col @max-[700px]/shell:items-stretch'>
      <div className='min-w-0 flex-1 space-y-1.5'>
        <Label htmlFor='article-source-url'>元 URL</Label>
        <Input
          id='article-source-url'
          type='url'
          value={form.sourceUrl}
          onChange={handleSourceUrl}
          placeholder='作品ページと同じなら空のまま'
        />
      </div>

      <div className='w-[180px] shrink-0 space-y-1.5 @max-[700px]/shell:w-full'>
        <Label htmlFor='article-published-at'>公開日時</Label>
        {/* 素の datetime-local は iOS Safari で右へはみ出し、空だと何も描かない */}
        <NativePickerInput
          id='article-published-at'
          kind='datetime-local'
          value={form.publishedAt}
          onChange={handlePublishedAt}
          placeholder='年/月/日 --:--'
        />
      </div>
    </div>
  );
}
