import { useState } from 'react';
import { TagCategory, TagSuggestion } from '../../services/api';
import { DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { UnifiedModal } from '../UnifiedModal';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import { isImeKeyEvent } from '@/utils/imeGuard';
import { useParentTagPicker } from '@/hooks/useParentTagPicker';
import { PanelSliderLayout } from './PanelSliderLayout';
import { TagCandidatePanel } from './TagCandidatePanel';
import { TagSelectedPanel } from './TagSelectedPanel';

interface NewTagDialogProps {
  open: boolean;
  initialName: string;
  categories: TagCategory[];
  allTags: TagSuggestion[];
  onConfirm: (name: string, categoryId: number | null, parentIds: number[]) => Promise<void>;
  onCancel: () => void;
}

export function NewTagDialog({ open, onCancel, ...formProps }: NewTagDialogProps) {
  return (
    <UnifiedModal
      open={open}
      onOpenChange={(o) => {
        if (!o) onCancel();
      }}
      className='w-full sm:max-w-2xl max-h-full flex flex-col p-6'
    >
      {/* 状態はフォーム側に持たせる。ダイアログは常時マウントで open だけが切り替わるが、
          中身は閉じるとアンマウントされるので、開くたびに初期状態から始まる。
          ダイアログ側に持つと成功時の「作成中...」や前回の親タグが次に持ち越される */}
      <NewTagForm {...formProps} onCancel={onCancel} />
    </UnifiedModal>
  );
}

function NewTagForm({
  initialName,
  categories,
  allTags,
  onConfirm,
  onCancel
}: Omit<NewTagDialogProps, 'open'>) {
  const [name, setName] = useState(initialName);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const parentPicker = useParentTagPicker(allTags, categories);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('タグ名を入力してください');
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      await onConfirm(
        trimmed,
        categoryId,
        parentPicker.parents.map((t) => t.id)
      );
    } catch {
      setError('タグの作成に失敗しました');
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className='flex min-h-0 flex-col gap-4'
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') e.preventDefault();
      }}
    >
      <DialogHeader>
        <DialogTitle>新規タグを作成</DialogTitle>
      </DialogHeader>

      {/* 低い画面でもボタンの段が隠れないよう、中身だけをスクロールさせる。
          -mx-1 px-1 は入力欄のフォーカスリングがスクロール枠で切れるのを防ぐ */}
      <div className='-mx-1 min-h-0 space-y-4 overflow-y-auto px-1 py-1'>
        <div className='flex flex-col gap-4 sm:flex-row'>
          {/* Tag Name */}
          <div className='flex-1 space-y-1.5'>
            <Label>タグ名</Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !isImeKeyEvent(e)) handleConfirm();
                if (e.key === 'Escape') onCancel();
              }}
            />
            {error && <p className='text-xs text-destructive'>{error}</p>}
          </div>

          {/* Category */}
          <div className='space-y-1.5 sm:w-40'>
            <Label>カテゴリ（任意）</Label>
            <Select
              value={categoryId != null ? String(categoryId) : '__none__'}
              onValueChange={(v) => setCategoryId(v === '__none__' ? null : Number(v))}
            >
              <SelectTrigger className='sm:w-full'>
                <SelectValue placeholder='未分類' />
              </SelectTrigger>
              {/* z-[80]: UnifiedModal のカード(z-70)より前面に出す（→ docs/lessons.md） */}
              <SelectContent className='z-[80]'>
                <SelectItem value='__none__'>未分類</SelectItem>
                {categories.map((c) => (
                  <SelectItem key={c.id} value={String(c.id)}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Parent Tags（@container: PanelSliderLayout が 2 列 / 切り替えをこの幅で決める） */}
        <div className='@container space-y-1.5'>
          <Label>親タグ（任意・複数可）</Label>
          <PanelSliderLayout
            rightLabel='選択済み'
            rightCount={parentPicker.parents.length}
            left={
              <TagCandidatePanel
                categories={parentPicker.categoryItems}
                suggestions={parentPicker.suggestions}
                selectedCategoryId={parentPicker.selectedCategoryId}
                onCategoryChange={parentPicker.setSelectedCategoryId}
                onTagClick={parentPicker.addParent}
                filterText={parentPicker.filterText}
                onFilterChange={parentPicker.setFilterText}
                emptyText={
                  parentPicker.filterText.trim()
                    ? 'タグが見つかりませんでした'
                    : 'タグが存在しません'
                }
                className='max-sm:h-56'
              />
            }
            right={
              <TagSelectedPanel
                tags={parentPicker.parents}
                onRemove={parentPicker.removeParent}
                emptyText='親タグなし'
                className='max-sm:h-56'
              />
            }
          />
        </div>
      </div>

      <DialogFooter>
        <Button type='button' variant='outline' onClick={onCancel}>
          キャンセル
        </Button>
        <Button type='button' onClick={handleConfirm} disabled={isSubmitting || !name.trim()}>
          {isSubmitting ? '作成中...' : '作成して追加'}
        </Button>
      </DialogFooter>
    </div>
  );
}
