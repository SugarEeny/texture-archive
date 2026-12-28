import { createElement, useState } from 'react';
import { ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react';
import { Button } from '../../../ui/button';
import { Input } from '../../../ui/input';
import { ViewIconPicker } from '../../../Sidebar/ViewIconPicker';
import { DEFAULT_VIEW_ICON, getViewIcon } from '../../../../utils/viewIcons';
import { safeRandomUUID } from '../../../../utils/uuid';
import type { LinkWidget, LinkWidgetItem } from '../../../../types/dashboard';
import type { WidgetFieldsPropsFor } from './types';

/**
 * クイックリンクウィジェットの設定。項目の追加 / 削除 / 並べ替えと、各項目の内容を編集する。
 *
 * **不正な値は保存しない**のがこの画面の要点。編集は即時保存（デバウンス PUT）なので、
 * zod が弾く値をそのまま onPatch へ流すと「入力した数秒後に保存だけが失敗する」形になり、
 * どの項目が悪いのか画面から分からない。そこで下書きをローカルに持ち、**通る値になった時だけ**
 * 親へ返す。画面には打った文字がそのまま残り、理由がその場に出る。
 *
 * 判定は server 側 linkWidgetSchema の写しで、片方だけ緩めると保存時に 400 が復活する。
 */

/** zod: items.max(20) */
const MAX_ITEMS = 20;
/** zod: label.min(1).max(40) / href.max(500) */
const LABEL_MAX = 40;
const HREF_MAX = 500;

/** server の internalHrefSchema と同じ正規表現（外部 URL・`javascript:`・`//` を弾く） */
const INTERNAL_HREF = /^\/(?!\/)[^\s]*$/;
const INVALID_HREF_MESSAGE = 'リンク先はアプリ内のパス（/ で始まる）を指定してください';
const EMPTY_LABEL_MESSAGE = 'ラベルを入力してください';

/** 追加直後の項目。**そのまま保存できる値**にしておく（空ラベルだと zod が弾く） */
function newItem(): LinkWidgetItem {
  return { id: safeRandomUUID(), icon: DEFAULT_VIEW_ICON, label: '新しいリンク', href: '/' };
}

type Field = 'label' | 'href';

function isValid(field: Field, value: string): boolean {
  if (field === 'label') return value.trim().length > 0 && value.length <= LABEL_MAX;
  return value.length <= HREF_MAX && INTERNAL_HREF.test(value);
}

interface RowProps {
  item: LinkWidgetItem;
  index: number;
  total: number;
  /** 表示中の値（下書きがあればそちら）。不正な値はここにだけ残り、親へは渡らない */
  draft: (field: Field) => string;
  onFieldChange: (field: Field, value: string) => void;
  onIconChange: (icon: string) => void;
  pickerOpen: boolean;
  onTogglePicker: () => void;
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
}

function LinkItemRow({
  item,
  index,
  total,
  draft,
  onFieldChange,
  onIconChange,
  pickerOpen,
  onTogglePicker,
  onMove,
  onRemove
}: RowProps) {
  const label = draft('label');
  const href = draft('href');
  const labelInvalid = !isValid('label', label);
  const hrefInvalid = !isValid('href', href);

  return (
    <li className='space-y-2 rounded-xl border border-border p-3'>
      <div className='flex items-center gap-2'>
        <Button
          type='button'
          variant='outline'
          size='icon'
          aria-label='アイコンを選ぶ'
          aria-expanded={pickerOpen}
          className='shrink-0'
          onClick={onTogglePicker}
        >
          {/* アイコンを `const Icon = ...` で受けると react-hooks/static-components が
              「レンダー中にコンポーネントを作った」と見なす（実体は表引きなので参照は安定）。
              ViewIconPicker と同じく createElement で描く */}
          {createElement(getViewIcon(item.icon), { className: 'h-4 w-4' })}
        </Button>
        <Input
          aria-label='ラベル'
          aria-invalid={labelInvalid}
          value={label}
          maxLength={LABEL_MAX}
          placeholder='表示名'
          onChange={(e) => onFieldChange('label', e.target.value)}
        />
        <div className='flex shrink-0 items-center'>
          <Button
            type='button'
            variant='ghost'
            size='icon'
            aria-label='上へ'
            disabled={index === 0}
            onClick={() => onMove(-1)}
          >
            <ChevronUp className='h-4 w-4' />
          </Button>
          <Button
            type='button'
            variant='ghost'
            size='icon'
            aria-label='下へ'
            disabled={index === total - 1}
            onClick={() => onMove(1)}
          >
            <ChevronDown className='h-4 w-4' />
          </Button>
          <Button
            type='button'
            variant='ghost'
            size='icon'
            aria-label='削除'
            className='text-destructive'
            onClick={onRemove}
          >
            <Trash2 className='h-4 w-4' />
          </Button>
        </div>
      </div>
      {labelInvalid && <p className='text-xs text-destructive'>{EMPTY_LABEL_MESSAGE}</p>}
      <Input
        aria-label='リンク先'
        aria-invalid={hrefInvalid}
        value={href}
        maxLength={HREF_MAX}
        placeholder='/contents?list=3'
        onChange={(e) => onFieldChange('href', e.target.value)}
      />
      {hrefInvalid && <p className='text-xs text-destructive'>{INVALID_HREF_MESSAGE}</p>}
      {/* ピッカーは開いた項目にだけ出す。22 個のグリッドを全項目に常設すると設定欄が縦に伸びきる */}
      {pickerOpen && <ViewIconPicker value={item.icon} onChange={onIconChange} />}
    </li>
  );
}

export function LinkFields({ widget, onPatch }: WidgetFieldsPropsFor<LinkWidget>) {
  const items = widget.items;
  // 下書きは「まだ親へ渡せない値」の置き場。キーは `${項目 ID}:${フィールド}`
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [pickerId, setPickerId] = useState<string | null>(null);

  const emit = (next: LinkWidgetItem[]) => onPatch({ items: next });

  const handleFieldChange = (item: LinkWidgetItem, field: Field, value: string) => {
    setDrafts((prev) => ({ ...prev, [`${item.id}:${field}`]: value }));
    if (!isValid(field, value)) return;
    emit(items.map((i) => (i.id === item.id ? { ...i, [field]: value } : i)));
  };

  const handleIconChange = (item: LinkWidgetItem, icon: string) => {
    emit(items.map((i) => (i.id === item.id ? { ...i, icon } : i)));
    setPickerId(null);
  };

  /** 隣と入れ替える。並びがそのまま表示順なので配列を動かすだけで済む */
  const handleMove = (index: number, delta: -1 | 1) => {
    const next = [...items];
    const to = index + delta;
    if (to < 0 || to >= next.length) return;
    [next[index], next[to]] = [next[to], next[index]];
    emit(next);
  };

  const handleRemove = (item: LinkWidgetItem) => {
    emit(items.filter((i) => i.id !== item.id));
    if (pickerId === item.id) setPickerId(null);
  };

  return (
    <div className='space-y-3'>
      {items.length === 0 ? (
        <p className='rounded-xl bg-muted p-3 text-sm text-muted-foreground'>
          リンクがまだありません
        </p>
      ) : (
        <ul className='space-y-2'>
          {items.map((item, index) => (
            <LinkItemRow
              key={item.id}
              item={item}
              index={index}
              total={items.length}
              draft={(field) => drafts[`${item.id}:${field}`] ?? item[field]}
              onFieldChange={(field, value) => handleFieldChange(item, field, value)}
              onIconChange={(icon) => handleIconChange(item, icon)}
              pickerOpen={pickerId === item.id}
              onTogglePicker={() => setPickerId(pickerId === item.id ? null : item.id)}
              onMove={(delta) => handleMove(index, delta)}
              onRemove={() => handleRemove(item)}
            />
          ))}
        </ul>
      )}
      <Button
        type='button'
        variant='outline'
        className='w-full gap-1'
        disabled={items.length >= MAX_ITEMS}
        onClick={() => emit([...items, newItem()])}
      >
        <Plus className='h-4 w-4' />
        リンクを追加
      </Button>
      {items.length >= MAX_ITEMS && (
        <p className='text-xs text-muted-foreground'>リンクは {MAX_ITEMS} 件までです</p>
      )}
    </div>
  );
}
