import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Label } from '@/components/ui/label';
import { EntityLinkRowEditor } from './EntityLinkRowEditor';
import {
  createLinkRow,
  moveLinkRow,
  removeLinkRow,
  setLinkRowLabel,
  setLinkRowPlatform,
  setLinkRowUrl
} from '@/utils/entityLinkRows';
import type { LinkRow, LinkRowPlatform } from '@/utils/entityLinkRows';

interface Props {
  value: LinkRow[];
  onChange: (rows: LinkRow[]) => void;
  /** 手動でプラットフォームを指定するときの候補 */
  platforms: LinkRowPlatform[];
  /**
   * 行の一覧を `max-h-64` で頭打ちにしてスクロールさせるか（既定 true）。
   * 親のカード自体がスクロールする広幅ダイアログでは二重スクロールになるので false にする
   */
  scrollable?: boolean;
}

/**
 * クリエイター / パブリッシャーの外部リンクを編集するパネル。
 * `EntityFormDialog` の `bodyExtra` へ差し込んで使う制御コンポーネントで、
 * 行の状態は呼び出し側（ダイアログ）が持つ。
 */
export function EntityLinksPanel({ value, onChange, platforms, scrollable = true }: Props) {
  const handleUrlChange = (index: number, url: string) =>
    onChange(setLinkRowUrl(value, index, url));
  const handleLabelChange = (index: number, label: string) =>
    onChange(setLinkRowLabel(value, index, label));
  const handlePlatformChange = (index: number, platform: LinkRowPlatform | null) =>
    onChange(setLinkRowPlatform(value, index, platform));
  const handleMove = (index: number, direction: -1 | 1) =>
    onChange(moveLinkRow(value, index, direction));
  const handleRemove = (index: number) => onChange(removeLinkRow(value, index));
  const handleAdd = () => onChange([...value, createLinkRow()]);

  return (
    // @container: 行の 1 行 / 2 段の切り替えは画面幅でなくこのパネルの幅で決める
    <div className='@container'>
      <Label className='mb-1'>外部リンク</Label>
      {/* UnifiedModal のカードは高さ上限もスクロールも持たないため、行が増えても
          モーダルが画面外へ伸びないようここで頭打ちにする（ドメイン入力欄と同じ扱い）。
          pr は行末ボタンのフォーカスリングがスクロール枠で切れるのを防ぐため */}
      {value.length > 0 && (
        <div
          data-testid='link-columns-header'
          className='mb-1 hidden gap-x-2 text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase @lg:grid @lg:grid-cols-[8rem_minmax(0,1fr)_auto]'
        >
          <span>プラットフォーム</span>
          <span>URL</span>
        </div>
      )}
      {value.length > 0 && (
        <ul
          className={cn(
            'flex flex-col gap-3 pr-1 @lg:gap-2',
            scrollable && 'max-h-64 overflow-y-auto'
          )}
        >
          {value.map((row, index) => (
            <EntityLinkRowEditor
              key={row.key}
              row={row}
              platforms={platforms}
              canMoveUp={index > 0}
              canMoveDown={index < value.length - 1}
              onUrlChange={(url) => handleUrlChange(index, url)}
              onLabelChange={(label) => handleLabelChange(index, label)}
              onPlatformChange={(platform) => handlePlatformChange(index, platform)}
              onMove={(direction) => handleMove(index, direction)}
              onRemove={() => handleRemove(index)}
            />
          ))}
        </ul>
      )}
      <Button variant='ghost' size='xs' className='mt-2 text-muted-foreground' onClick={handleAdd}>
        <Plus />
        リンクを追加
      </Button>
    </div>
  );
}
