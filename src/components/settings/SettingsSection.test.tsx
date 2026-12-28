import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { House } from 'lucide-react';
import { SettingsSection } from './SettingsSection';
import { AdminSettingsDivider } from './AdminSettingsDivider';

describe('SettingsSection', () => {
  it.each([
    ['device', 'この端末'],
    ['account', 'アカウント'],
    ['server', 'サーバー全体']
  ] as const)('見出しの横に保存先の札を出す（%s）', (scope, label) => {
    render(
      <SettingsSection id='home' title='ホーム' icon={House} scope={scope}>
        <p>中身</p>
      </SettingsSection>
    );
    const section = screen.getByRole('region', { name: 'ホーム' });
    expect(within(section).getByRole('heading', { name: 'ホーム' })).toBeInTheDocument();
    expect(within(section).getByText(label)).toBeInTheDocument();
    expect(within(section).getByText('中身')).toBeInTheDocument();
  });

  it('補足と、見出しの右端の操作を出せる', () => {
    render(
      <SettingsSection
        id='api-keys'
        title='API キー'
        icon={House}
        scope='account'
        description='接続するための鍵です'
        action={<button type='button'>発行</button>}
      >
        <p>中身</p>
      </SettingsSection>
    );
    expect(screen.getByText('接続するための鍵です')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '発行' })).toBeInTheDocument();
  });
});

describe('AdminSettingsDivider', () => {
  it('ここから下が管理者だけの設定だと伝える', () => {
    render(<AdminSettingsDivider />);
    expect(screen.getByText('サーバー全体の設定')).toBeInTheDocument();
    expect(screen.getByText(/管理者だけに表示されます/)).toBeInTheDocument();
  });
});
