import { useId } from 'react';
import { Label } from '../../ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select';
import { INFO_ITEM_OPTIONS } from '../../../utils/document/infoSlots';
import type {
  DocumentInfoItem,
  DocumentViewerSettings
} from '../../../utils/document/viewerSettings';

/** 情報帯の6枠と、それを保存する設定キーの対応（並びがそのまま画面の配置になる） */
const SLOTS: { key: keyof DocumentViewerSettings & `info${string}`; label: string }[] = [
  { key: 'infoTopLeft', label: '上段 左' },
  { key: 'infoTopCenter', label: '上段 中央' },
  { key: 'infoTopRight', label: '上段 右' },
  { key: 'infoBottomLeft', label: '下段 左' },
  { key: 'infoBottomCenter', label: '下段 中央' },
  { key: 'infoBottomRight', label: '下段 右' }
];

interface Props {
  settings: DocumentViewerSettings;
  onChange: (patch: Partial<DocumentViewerSettings>) => void;
}

/**
 * 本文の上下に常時表示する情報の4隅を選ぶ。5選択肢 × 4スロットあるため
 * ChoiceCardGroup（Choice Card）ではなくセレクトで並べる。
 */
export function DocumentInfoSlotFields({ settings, onChange }: Props) {
  const groupId = useId();
  return (
    <div data-setting='情報表示' className='space-y-2'>
      <p data-setting-label className='text-base font-medium'>
        情報表示
      </p>
      <p className='text-xs text-muted-foreground'>
        本文の上下に常時表示します（バーを隠していても見えます）。
      </p>
      {/* sm 以上は3列 = 画面の左/中央/右と同じ並びになる */}
      <div className='grid grid-cols-1 gap-3 sm:grid-cols-3'>
        {SLOTS.map(({ key, label }) => (
          <div key={key} className='space-y-1.5'>
            <Label htmlFor={`${groupId}-${key}`} className='text-sm font-normal'>
              {label}
            </Label>
            <Select
              value={settings[key]}
              onValueChange={(v) => onChange({ [key]: v as DocumentInfoItem })}
            >
              <SelectTrigger id={`${groupId}-${key}`} className='w-full'>
                <SelectValue />
              </SelectTrigger>
              {/* z-[80]: UnifiedModal の backdrop(z-60)/カード(z-70) より前面に出す。
                  既定の z-50 のままだと候補がカードの背後に開き、次のクリックが backdrop に
                  当たってモーダルごと閉じる（→ docs/lessons.md） */}
              <SelectContent className='z-[80]'>
                {INFO_ITEM_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ))}
      </div>
    </div>
  );
}
