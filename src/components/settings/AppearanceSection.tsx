import { useTheme } from 'next-themes';
import { SlidersHorizontal } from 'lucide-react';
import { ChoiceCardGroup } from '../common/ChoiceCardGroup';
import { SettingSwitchRow } from '../viewer/SettingSwitchRow';
import { SettingsSection } from './SettingsSection';
import { useColorPalette, type ColorPalette } from '../../hooks/useColorPalette';
import { useMarqueeSetting } from '../../hooks/useMarqueeSetting';

const PALETTE_OPTIONS = [
  { value: 'accent', label: 'アクセント' },
  { value: 'mono', label: 'モノクロ' }
];

const THEME_OPTIONS = [
  { value: 'light', label: 'ライト' },
  { value: 'dark', label: 'ダーク' },
  { value: 'system', label: 'システム' }
];

/** 見た目の節。配色・明るさ・長い名前を流すか（いずれも端末に保存） */
export function AppearanceSection() {
  const { theme, setTheme } = useTheme();
  const { palette, setPalette } = useColorPalette();
  const { marquee, setMarquee } = useMarqueeSetting();
  return (
    <SettingsSection id='look' title='見た目' icon={SlidersHorizontal} scope='device'>
      <ChoiceCardGroup
        label='配色'
        value={palette}
        onChange={(v) => setPalette(v as ColorPalette)}
        options={PALETTE_OPTIONS}
      />
      <ChoiceCardGroup
        label='明るさ'
        value={theme ?? 'system'}
        onChange={setTheme}
        options={THEME_OPTIONS}
      />
      <SettingSwitchRow
        label='長い名前を流して表示する'
        checked={marquee}
        onChange={setMarquee}
        description='欄に収まらない曲名などを横に流します'
      />
    </SettingsSection>
  );
}
