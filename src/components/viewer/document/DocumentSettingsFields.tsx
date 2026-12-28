import { ChoiceCardGroup } from '../../common/ChoiceCardGroup';
import { SliderNumberField } from '../../common/SliderNumberField';
import { SettingSwitchRow } from '../SettingSwitchRow';
import type { DocumentViewerSettings } from '../../../utils/document/viewerSettings';
import { DocumentInfoSlotFields } from './DocumentInfoSlotFields';

const WRITING_MODE_OPTIONS = [
  { value: 'horizontal', label: '横書き' },
  { value: 'vertical', label: '縦書き' }
];
const FONT_OPTIONS = [
  { value: 'mincho', label: '明朝' },
  { value: 'gothic', label: 'ゴシック' }
];
const THEME_OPTIONS = [
  { value: 'light', label: '白' },
  { value: 'dark', label: '黒' },
  { value: 'sepia', label: 'セピア' }
];
const PAGE_MODE_OPTIONS = [
  { value: 'paged', label: 'ページ送り' },
  { value: 'scroll', label: 'スクロール' }
];
// 画面サイズの条件は選べないときの理由（disabledNote）で伝える。選べる時点で条件は満たしている
const LAYOUT_OPTIONS = [
  { value: 'single', label: '単ページ', description: '1ページずつ表示' },
  { value: 'spread', label: '見開き', description: '2ページ並べて表示' }
];
const PROGRESS_DISPLAY_OPTIONS = [
  { value: 'percent', label: '進捗率' },
  { value: 'page', label: 'ページ数' }
];

interface DocumentSettingsFieldsProps {
  settings: DocumentViewerSettings;
  onChange: (patch: Partial<DocumentViewerSettings>) => void;
  /**
   * 現在の画面が見開きに耐えるか（spreadGeometry.canUseSpread）。false なら見開きを選べない。
   * 既定 true: /settings は本文の viewport を持たないため、画面サイズは呼び出し側が判断する
   */
  canSpread?: boolean;
  /** ページめくりアニメーション（端末ごと localStorage。サーバー設定とは別系統） */
  pageAnimation?: boolean;
  /** 指定時のみアニメスイッチ行を描画する（in-viewer 表示設定でのみ切替） */
  onPageAnimationChange?: (v: boolean) => void;
}

/** 文章ビューアー表示設定のフィールド群（ダイアログ / 設定画面パネル で共有）。 */
export function DocumentSettingsFields({
  settings,
  onChange,
  canSpread = true,
  pageAnimation,
  onPageAnimationChange
}: DocumentSettingsFieldsProps) {
  // 見開きはページ送り方式かつ大きな横長画面でしか成立しない。選べない理由は分けて出す
  const isScroll = settings.pageMode === 'scroll';
  const layoutDisabled = isScroll || !canSpread;
  const layoutNote = isScroll
    ? '連続スクロールでは利用できません'
    : '見開きは横長で幅の広い画面でのみ利用できます';

  return (
    <div className='space-y-5'>
      <ChoiceCardGroup
        label='書字方向'
        value={settings.writingMode}
        onChange={(v) => onChange({ writingMode: v as DocumentViewerSettings['writingMode'] })}
        options={WRITING_MODE_OPTIONS}
      />
      <ChoiceCardGroup
        label='ページ送り方式'
        value={settings.pageMode}
        onChange={(v) => onChange({ pageMode: v as DocumentViewerSettings['pageMode'] })}
        options={PAGE_MODE_OPTIONS}
      />
      <ChoiceCardGroup
        label='本文レイアウト'
        value={settings.layout}
        onChange={(v) => onChange({ layout: v as DocumentViewerSettings['layout'] })}
        options={LAYOUT_OPTIONS}
        disabled={layoutDisabled}
        disabledNote={layoutNote}
      />
      <SettingSwitchRow
        label='見開きの区切り線'
        description='見開きのノド（中央）に細い線を引く'
        checked={settings.spreadDivider}
        onChange={(v) => onChange({ spreadDivider: v })}
        disabled={settings.layout !== 'spread'}
        disabledNote='見開き表示のときだけ使えます'
      />
      {onPageAnimationChange && (
        <SettingSwitchRow
          label='ページめくりアニメーション'
          description='キー / タップ / ホイールのページ送りをスライド表示（端末ごとに保存）'
          checked={pageAnimation ?? true}
          onChange={onPageAnimationChange}
        />
      )}
      <ChoiceCardGroup
        label='進捗表示'
        value={settings.progressDisplay}
        onChange={(v) =>
          onChange({ progressDisplay: v as DocumentViewerSettings['progressDisplay'] })
        }
        options={PROGRESS_DISPLAY_OPTIONS}
      />
      <ChoiceCardGroup
        label='フォント'
        value={settings.fontFamily}
        onChange={(v) => onChange({ fontFamily: v as DocumentViewerSettings['fontFamily'] })}
        options={FONT_OPTIONS}
      />
      <SliderNumberField
        label='文字サイズ'
        value={settings.fontSize}
        min={12}
        max={32}
        step={1}
        unit='px'
        onChange={(v) => onChange({ fontSize: v })}
      />
      <SliderNumberField
        label='行間'
        value={settings.lineHeight}
        min={1.2}
        max={2.6}
        step={0.1}
        onChange={(v) => onChange({ lineHeight: v })}
      />
      <SliderNumberField
        label='余白'
        value={settings.pageMargin}
        min={0}
        max={64}
        step={4}
        unit='px'
        onChange={(v) => onChange({ pageMargin: v })}
      />
      <ChoiceCardGroup
        label='テーマ'
        value={settings.theme}
        onChange={(v) => onChange({ theme: v as DocumentViewerSettings['theme'] })}
        options={THEME_OPTIONS}
      />
      <SettingSwitchRow
        label='ルビ表示'
        checked={settings.ruby}
        onChange={(v) => onChange({ ruby: v })}
      />
      <DocumentInfoSlotFields settings={settings} onChange={onChange} />
    </div>
  );
}
