import { Input } from '../../ui/input';
import { Label } from '../../ui/label';
import { ChoiceCardGroup } from '../../common/ChoiceCardGroup';
import { SettingValueStepper } from '../../contents/SettingValueStepper';
import { SettingSwitchRow } from '../../viewer/SettingSwitchRow';
import { ViewIconPicker } from '../../Sidebar/ViewIconPicker';
import { clampBodyToRows, rescaleBodyForCols } from '../../../utils/dashboardResize';
import { DASHBOARD_COLS_OPTIONS } from '../../../types/dashboard';
import type { DashboardCols, DashboardDetail, DashboardFitMode } from '../../../types/dashboard';

/**
 * 編集ドロワーの「キャンバス」タブ。ダッシュボード自身のメタ（名前 / アイコン / グリッド）を編む。
 *
 * 行の高さ（scroll）と行数（fit）は排他なので、モードに応じて片方だけ出す。
 * 両方常に出すと「いま効いていない方」を触って変わらないという迷いを生むため。
 *
 * **グリッドの形を変える操作は body の座標も一緒に返す**。列数は座標の分母そのものなので、
 * メタだけ変えると「48 列にしただけで全部が半分の大きさになる」。行数の上限を下げたときは
 * 画面外に取り残される要素が出る。いずれも1回の onChange にまとめる（分けると片方だけ
 * 保存され得る＝保存は最後の1回で丸ごと差し替わるため）。
 */
interface Props {
  dashboard: DashboardDetail;
  onChange: (next: DashboardDetail) => void;
}

const COLS_OPTIONS = DASHBOARD_COLS_OPTIONS.map((value) => ({
  value: String(value),
  label: `${value} 列`
}));

const FIT_MODE_OPTIONS: { value: DashboardFitMode; label: string; description: string }[] = [
  { value: 'scroll', label: '可変高スクロール', description: '行の高さを固定して縦に伸ばす' },
  { value: 'fit', label: '1画面フィット', description: '行数を決めて1画面に収める' }
];

export function CanvasPanel({ dashboard, onChange }: Props) {
  const patch = (part: Partial<DashboardDetail>) => onChange({ ...dashboard, ...part });

  const handleColsChange = (cols: DashboardCols) =>
    patch({ cols, body: rescaleBodyForCols(dashboard.body, dashboard.cols, cols) });

  /** 減らしたときだけ収める。増やす方向でははみ出しようがないので元の body をそのまま返す */
  const handleRowsChange = (rows: number) =>
    patch({
      rows,
      body:
        rows < dashboard.rows
          ? clampBodyToRows(dashboard.body, dashboard.cols, rows)
          : dashboard.body
    });

  /** scroll は下へ伸びていられるので、fit へ移った瞬間に画面外へ出るものが生まれる */
  const handleFitModeChange = (fitMode: DashboardFitMode) =>
    patch({
      fitMode,
      body:
        fitMode === 'fit'
          ? clampBodyToRows(dashboard.body, dashboard.cols, dashboard.rows)
          : dashboard.body
    });

  return (
    <div className='space-y-4'>
      <div className='space-y-2'>
        <Label htmlFor='dashboard-name'>名前</Label>
        <Input
          id='dashboard-name'
          value={dashboard.name}
          maxLength={50}
          onChange={(e) => patch({ name: e.target.value })}
        />
      </div>

      <div className='space-y-2'>
        <p className='text-sm font-medium'>アイコン</p>
        <ViewIconPicker value={dashboard.icon} onChange={(icon) => patch({ icon })} />
      </div>

      <ChoiceCardGroup
        label='列数'
        value={String(dashboard.cols)}
        onChange={(v) => handleColsChange(Number(v) as DashboardCols)}
        options={COLS_OPTIONS}
        description='大きいほど細かく置ける（置いてある要素の大きさは変わらない）'
      />

      <SettingSwitchRow
        label='重なりを許可'
        description='オフ: 重ならないように置く / オン: 自由に重ねられる'
        checked={dashboard.allowOverlap}
        onChange={(allowOverlap) => patch({ allowOverlap })}
      />

      <ChoiceCardGroup
        label='表示モード'
        value={dashboard.fitMode}
        onChange={(v) => handleFitModeChange(v as DashboardFitMode)}
        options={FIT_MODE_OPTIONS}
      />

      {dashboard.fitMode === 'scroll' ? (
        <SettingValueStepper
          label='行の高さ'
          value={dashboard.rowHeight}
          min={8}
          max={200}
          step={4}
          unit='px'
          onChange={(v) => patch({ rowHeight: v })}
        />
      ) : (
        <SettingValueStepper
          label='行数'
          value={dashboard.rows}
          min={2}
          max={64}
          onChange={handleRowsChange}
        />
      )}
    </div>
  );
}
