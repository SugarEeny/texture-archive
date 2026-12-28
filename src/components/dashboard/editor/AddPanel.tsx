import { FolderPlus } from 'lucide-react';
import { Button } from '../../ui/button';
import { WIDGET_TYPE_ICON, WIDGET_TYPE_LABEL } from '../../../utils/dashboardLayers';
import type { DashboardWidgetType } from '@/types/dashboard';

/**
 * 編集ドロワーの「追加」タブ。ウィジェット4種とグループを置く入口だけを持つ。
 *
 * どこへ入るか（選択中のグループ or 新しい単体グループ）は結果が見えないと分かりにくいので、
 * ボタンの下に1行で明示する。押した後の選択移動は呼び出し側（ドロワー）の責務。
 */
interface Props {
  onAddWidget: (type: DashboardWidgetType) => void;
  onAddGroup: () => void;
  /** 選択中グループの見出し。未選択 / ウィジェット選択中は null */
  targetGroupTitle: string | null;
  /** 選択中がグループかどうか（見出し無しのグループでも「中に入る」と伝えるため） */
  hasTargetGroup: boolean;
}

// 種別名とアイコンはレイヤーパネルと共有（dashboardLayers）。ここに持つと種別を足したときに
// 片方だけ古い名前 / 絵になる。note は「追加」タブでしか出さない補足なのでここに残す
const WIDGETS: { type: DashboardWidgetType; note: string }[] = [
  { type: 'content-list', note: '条件に合う作品を並べる' },
  { type: 'content-single', note: '1作品を大きく飾る' },
  { type: 'text', note: '見出しやメモ' },
  { type: 'link', note: 'アプリ内へのリンク集' }
];

export function AddPanel({ onAddWidget, onAddGroup, targetGroupTitle, hasTargetGroup }: Props) {
  const destination = hasTargetGroup
    ? `${targetGroupTitle ? `「${targetGroupTitle}」` : '選択中のグループ'}の中に追加します`
    : 'ウィジェット1つ分のグループを新しく作って、その中に追加します';

  return (
    <div className='space-y-4'>
      <div className='grid grid-cols-2 gap-2'>
        {WIDGETS.map((widget) => {
          const Icon = WIDGET_TYPE_ICON[widget.type];
          const label = WIDGET_TYPE_LABEL[widget.type];
          return (
            <Button
              key={widget.type}
              type='button'
              variant='outline'
              // 補足文まで読み上げ名に入ると長いので、ボタン名は種別名だけにする
              aria-label={label}
              onClick={() => onAddWidget(widget.type)}
              className='h-auto flex-col items-start gap-1 p-3 text-left whitespace-normal'
            >
              <span className='flex items-center gap-2 text-sm font-medium'>
                <Icon className='h-4 w-4' />
                {label}
              </span>
              <span className='text-xs font-normal text-muted-foreground'>{widget.note}</span>
            </Button>
          );
        })}
      </div>
      <p className='text-xs text-muted-foreground'>{destination}</p>

      <div className='space-y-2 border-t border-border pt-4'>
        <Button type='button' variant='secondary' onClick={onAddGroup} className='w-full gap-2'>
          <FolderPlus className='h-4 w-4' />
          グループを追加
        </Button>
        <p className='text-xs text-muted-foreground'>
          グループは複数のウィジェットをまとめて動かす箱です。見出しを付けられます。
        </p>
      </div>
    </div>
  );
}
