import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import type {
  CreatorProfileDetailResponse,
  ProfileComparisonRow
} from '../../../../server/helpers/inbox/creators/creatorInboxDtoTypes';
import { ProfileComparisonTable } from './ProfileComparisonTable';

const rows: ProfileComparisonRow[] = [
  { field: 'userId', state: 'notReflected', addCount: 0 },
  { field: 'name', state: 'same', addCount: 0 },
  { field: 'links', state: 'willAdd', addCount: 1 },
  { field: 'icon', state: 'willReflect', addCount: 0 },
  { field: 'adult', state: 'willReflect', addCount: 0 },
  { field: 'cover', state: 'masterHasValue', addCount: 0 },
  { field: 'category', state: 'notReflected', addCount: 0 },
  { field: 'description', state: 'notReflected', addCount: 0 }
];

const detail = (
  over: Partial<CreatorProfileDetailResponse> = {}
): CreatorProfileDetailResponse => ({
  profile: {
    id: 10,
    platformId: 1,
    platform: 'pixivFANBOX',
    externalId: '9777302',
    name: 'ICHIZEN-RYUU',
    userId: '9777302',
    description: 'twitter：@ICHIZEN_RYUU2',
    links: ['https://www.pixiv.net/users/9777302', 'https://twitter.com/ICHIZEN_RYUU2'],
    category: 'illustrations',
    adult: true,
    iconUrl: '/api/inbox/creator-profiles/10/icon?v=icon-aaa.png',
    coverUrl: '/api/inbox/creator-profiles/10/cover?v=cover-bbb.png',
    lastSeenAt: '2026-10-11T00:00:00.000Z'
  },
  master: {
    id: 5,
    name: 'ICHIZEN-RYUU',
    links: ['https://www.pixiv.net/users/9777302'],
    iconPath: null,
    coverPath: 'creators/5/cover-0123456789ab.png',
    adult: false
  },
  rows,
  ...over
});

describe('ProfileComparisonTable（PC）', () => {
  it('列見出し（項目 / 届いた値 / マスタの値 / 状態）と、キャンバスの順の行', () => {
    render(<ProfileComparisonTable detail={detail()} />);
    for (const h of ['項目', '届いた値', 'マスタの値', '状態']) {
      expect(screen.getByText(h)).toBeInTheDocument();
    }
    const labels = [
      'アイコン',
      'カバー',
      'リンク',
      '紹介文',
      'カテゴリ',
      '成人向け',
      '名前',
      'ユーザー ID'
    ];
    const text = document.body.textContent ?? '';
    const idx = labels.map((l) => text.indexOf(l));
    expect([...idx].sort((a, b) => a - b)).toEqual(idx);
  });

  it('状態タグ: 確定で反映 / マスタに値あり（警告枠）/ 確定で 1 件追加 / 一致 / 反映しない', () => {
    render(<ProfileComparisonTable detail={detail()} />);
    expect(screen.getAllByText('確定で反映')).toHaveLength(2);
    expect(screen.getByText('マスタに値あり').className).toContain('border-warning');
    expect(screen.getByText('確定で 1 件追加')).toBeInTheDocument();
    expect(screen.getByText('一致').className).toContain('text-success');
    expect(screen.getAllByText('反映しない')).toHaveLength(3);
  });

  it('届いた画像は iconUrl / coverUrl、マスタの画像は版つき URL、無ければ「未設定」', () => {
    render(<ProfileComparisonTable detail={detail()} />);
    const received = screen.getAllByAltText('届いた値').map((i) => i.getAttribute('src'));
    expect(received).toEqual([
      '/api/inbox/creator-profiles/10/icon?v=icon-aaa.png',
      '/api/inbox/creator-profiles/10/cover?v=cover-bbb.png'
    ]);
    const master = screen.getAllByAltText('マスタの値');
    expect(master).toHaveLength(1);
    expect(master[0].getAttribute('src')).toContain('/api/media/creators/5/cover');
    expect(screen.getByText('未設定')).toBeInTheDocument();
  });

  it('紹介文・カテゴリ・ユーザー ID は値を見せたうえで「反映しない」', () => {
    render(<ProfileComparisonTable detail={detail()} />);
    expect(screen.getByText('twitter：@ICHIZEN_RYUU2')).toBeInTheDocument();
    expect(screen.getByText('illustrations')).toBeInTheDocument();
    expect(screen.getByText('9777302')).toBeInTheDocument();
  });

  it('成人向けは届いた値とマスタの値（あり / なし、未設定）を並べ、反映する項目として示す', () => {
    render(<ProfileComparisonTable detail={detail()} />);
    expect(screen.getByText('あり')).toBeInTheDocument();
    expect(screen.getByText('なし')).toBeInTheDocument();
    const withNull = detail();
    render(
      <ProfileComparisonTable
        detail={{ ...withNull, master: { ...withNull.master!, adult: null } }}
      />
    );
    expect(screen.getAllByText('未設定').length).toBeGreaterThan(0);
  });

  it('対応が無い（master が null）ならマスタの値は「—」', () => {
    render(<ProfileComparisonTable detail={detail({ master: null })} />);
    expect(screen.queryAllByAltText('マスタの値')).toHaveLength(0);
    expect(screen.queryByText('未設定')).not.toBeInTheDocument();
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
  });
});

describe('ProfileComparisonTable（SP）', () => {
  it('項目ごとの縦積み。紹介文・カテゴリ・ユーザー ID は「その他」の 1 行。成人向けは独立した行', () => {
    render(<ProfileComparisonTable detail={detail()} variant='sp' />);
    expect(screen.queryByText('届いた値')).not.toBeInTheDocument();
    expect(screen.getByText('その他')).toBeInTheDocument();
    expect(screen.getByText('紹介文・カテゴリ・ユーザー ID')).toBeInTheDocument();
    expect(screen.queryByText('カテゴリ')).not.toBeInTheDocument();
    expect(screen.getAllByText('反映しない')).toHaveLength(1);
    const adultRow = screen.getByText('成人向け').parentElement as HTMLElement;
    expect(within(adultRow).getByText('あり')).toBeInTheDocument();
    expect(within(adultRow).getByText('確定で反映')).toBeInTheDocument();
  });

  it('画像の行はマスタの有無を注記する（マスタは未設定 / マスタにあり）', () => {
    render(<ProfileComparisonTable detail={detail()} variant='sp' />);
    expect(screen.getByText('マスタは未設定')).toBeInTheDocument();
    expect(screen.getByText('マスタにあり')).toBeInTheDocument();
    const iconRow = screen.getByText('アイコン').parentElement as HTMLElement;
    expect(within(iconRow).getByText('確定で反映')).toBeInTheDocument();
  });
});
