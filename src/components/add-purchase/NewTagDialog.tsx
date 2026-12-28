import { useState } from 'react';
import { includesMatch } from '@/utils/kanaMatch';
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
import { Tag } from '../common/Tag';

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
      className='w-full sm:max-w-md p-6 space-y-4'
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
  const [parentIds, setParentIds] = useState<number[]>([]);
  const [parentInput, setParentInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedParents = allTags.filter((t) => parentIds.includes(t.id));

  const parentSuggestions = allTags.filter(
    (t) =>
      !parentIds.includes(t.id) && parentInput.trim() && includesMatch(t.name, parentInput.trim())
  );

  const addParent = (tag: TagSuggestion) => {
    setParentIds((prev) => [...prev, tag.id]);
    setParentInput('');
  };

  const removeParent = (id: number) => {
    setParentIds((prev) => prev.filter((p) => p !== id));
  };

  const handleConfirm = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('タグ名を入力してください');
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      await onConfirm(trimmed, categoryId, parentIds);
    } catch {
      setError('タグの作成に失敗しました');
      setIsSubmitting(false);
    }
  };

  return (
    <div
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') e.preventDefault();
      }}
    >
      <DialogHeader>
        <DialogTitle>新規タグを作成</DialogTitle>
      </DialogHeader>

      <div className='space-y-4 py-2'>
        {/* Tag Name */}
        <div className='space-y-1.5'>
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
        <div className='space-y-1.5'>
          <Label>カテゴリ（任意）</Label>
          <Select
            value={categoryId != null ? String(categoryId) : '__none__'}
            onValueChange={(v) => setCategoryId(v === '__none__' ? null : Number(v))}
          >
            <SelectTrigger>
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

        {/* Parent Tags */}
        <div className='space-y-1.5'>
          <Label>親タグ（任意・複数可）</Label>
          <div className='flex flex-wrap gap-1.5 min-h-9 px-3 py-2 border border-input rounded-xl focus-within:ring-1 focus-within:ring-ring'>
            {selectedParents.map((t) => (
              <Tag key={t.id} variant='accent' className='gap-1'>
                {t.name}
                {/* 押すと外れるので destructive を予告する（§6.1） */}
                <button
                  type='button'
                  className='hover:text-destructive'
                  onClick={() => removeParent(t.id)}
                >
                  ×
                </button>
              </Tag>
            ))}
            <input
              type='text'
              className='flex-1 min-w-[80px] text-sm outline-none bg-transparent placeholder:text-muted-foreground'
              value={parentInput}
              onChange={(e) => setParentInput(e.target.value)}
              placeholder={selectedParents.length === 0 ? 'タグ名で検索...' : '追加...'}
              onKeyDown={(e) => {
                if (e.key === 'Escape') onCancel();
                if (e.key === 'Backspace' && !parentInput && parentIds.length > 0) {
                  setParentIds((prev) => prev.slice(0, -1));
                }
              }}
            />
          </div>
          {parentSuggestions.length > 0 && (
            <div className='flex flex-wrap gap-1 mt-1'>
              {parentSuggestions.slice(0, 12).map((t) => (
                <button
                  key={t.id}
                  type='button'
                  className='text-xs bg-muted hover:bg-primary/10 hover:text-primary px-2 py-0.5 rounded-full transition-colors'
                  onClick={() => addParent(t)}
                >
                  ＋ {t.name}
                </button>
              ))}
            </div>
          )}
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
