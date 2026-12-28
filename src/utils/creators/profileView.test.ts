import { describe, it, expect } from 'vitest';
import type {
  MasterCreatorProfileDto,
  ProfileComparisonRow,
  ProfileField,
  ProfileRowState,
  ReceivedCreatorProfileDto
} from '../../../server/helpers/inbox/creators/creatorInboxDtoTypes';
import {
  PROFILE_FIELD_LABEL,
  describeConfirmBand,
  MISSING_CREATOR_HINT,
  masterCell,
  profileStateLabel,
  profileStateTone,
  receivedCell,
  sortProfileRows
} from './profileView';

const row = (field: ProfileField, state: ProfileRowState, addCount = 0): ProfileComparisonRow => ({
  field,
  state,
  addCount
});

describe('PROFILE_FIELD_LABEL', () => {
  it('8 項目の日本語ラベル', () => {
    expect(PROFILE_FIELD_LABEL).toEqual({
      icon: 'アイコン',
      cover: 'カバー',
      links: 'リンク',
      name: '名前',
      description: '紹介文',
      category: 'カテゴリ',
      adult: '成人向け',
      userId: 'ユーザー ID'
    });
  });
});

describe('profileStateLabel', () => {
  it('状態ごとの文言', () => {
    expect(profileStateLabel(row('icon', 'willReflect'))).toBe('確定で反映');
    expect(profileStateLabel(row('links', 'willAdd', 2))).toBe('確定で 2 件追加');
    expect(profileStateLabel(row('cover', 'masterHasValue'))).toBe('マスタに値あり');
    expect(profileStateLabel(row('name', 'same'))).toBe('一致');
    expect(profileStateLabel(row('adult', 'notReflected'))).toBe('反映しない');
    expect(profileStateLabel(row('icon', 'afterMapping'))).toBe('対応づけ後に反映');
  });
});

describe('profileStateTone', () => {
  it('反映する = strong / マスタに値あり = warning / 一致 = success / それ以外 = muted', () => {
    expect(profileStateTone('willReflect')).toBe('strong');
    expect(profileStateTone('willAdd')).toBe('strong');
    expect(profileStateTone('masterHasValue')).toBe('warning');
    expect(profileStateTone('same')).toBe('success');
    expect(profileStateTone('notReflected')).toBe('muted');
    expect(profileStateTone('afterMapping')).toBe('muted');
  });
});

describe('sortProfileRows', () => {
  it('キャンバスの順（アイコン → カバー → リンク → 紹介文 … → 名前 → ユーザー ID）に並べ直す', () => {
    const rows = [
      row('userId', 'notReflected'),
      row('name', 'same'),
      row('links', 'willAdd', 1),
      row('icon', 'willReflect'),
      row('adult', 'notReflected'),
      row('cover', 'masterHasValue'),
      row('category', 'notReflected'),
      row('description', 'notReflected')
    ];
    expect(sortProfileRows(rows).map((r) => r.field)).toEqual([
      'icon',
      'cover',
      'links',
      'description',
      'category',
      'adult',
      'name',
      'userId'
    ]);
  });
});

describe('receivedCell / masterCell', () => {
  const received: ReceivedCreatorProfileDto = {
    id: 1,
    platformId: 1,
    platform: 'pixivFANBOX',
    externalId: 'x',
    name: 'ICHIZEN-RYUU',
    userId: '9777302',
    description: '紹介',
    links: ['https://a.example/1', 'https://b.example/2'],
    category: null,
    adult: true,
    iconUrl: '/api/inbox/creator-profiles/1/icon?v=icon-aaa.png',
    coverUrl: null,
    lastSeenAt: '2026-10-11T00:00:00.000Z'
  };
  const master: MasterCreatorProfileDto = {
    id: 5,
    name: 'マスタ名',
    links: [],
    iconPath: null,
    coverPath: 'creators/5/cover-0123456789ab.png',
    adult: null
  };

  it('届いた側: 画像は URL、無ければ「—」。文字は行、成人向けは あり / なし', () => {
    expect(receivedCell('icon', received)).toEqual({ type: 'image', url: received.iconUrl });
    expect(receivedCell('cover', received)).toEqual({ type: 'empty', text: '—' });
    expect(receivedCell('links', received)).toEqual({
      type: 'lines',
      lines: ['https://a.example/1', 'https://b.example/2']
    });
    expect(receivedCell('category', received)).toEqual({ type: 'empty', text: '—' });
    expect(receivedCell('adult', received)).toEqual({ type: 'lines', lines: ['あり'] });
    expect(receivedCell('adult', { ...received, adult: false })).toEqual({
      type: 'lines',
      lines: ['なし']
    });
    expect(receivedCell('adult', { ...received, adult: null })).toEqual({
      type: 'empty',
      text: '—'
    });
    expect(receivedCell('userId', received)).toEqual({ type: 'lines', lines: ['9777302'] });
  });

  it('マスタ側: 画像は版つき URL、無ければ「未設定」。反映しない項目は「—」', () => {
    expect(masterCell('icon', master)).toEqual({ type: 'empty', text: '未設定' });
    const cover = masterCell('cover', master);
    expect(cover.type).toBe('image');
    expect(cover.type === 'image' && cover.url).toContain('/api/media/creators/5/cover');
    expect(masterCell('links', master)).toEqual({ type: 'empty', text: '—' });
    expect(masterCell('name', master)).toEqual({ type: 'lines', lines: ['マスタ名'] });
    expect(masterCell('description', master)).toEqual({ type: 'empty', text: '—' });
  });

  it('マスタ側の成人向け: 未設定 / あり / なし', () => {
    expect(masterCell('adult', master)).toEqual({ type: 'empty', text: '未設定' });
    expect(masterCell('adult', { ...master, adult: true })).toEqual({
      type: 'lines',
      lines: ['あり']
    });
    expect(masterCell('adult', { ...master, adult: false })).toEqual({
      type: 'lines',
      lines: ['なし']
    });
  });

  it('対応が無ければ（master が null）どの項目も「—」', () => {
    expect(masterCell('icon', null)).toEqual({ type: 'empty', text: '—' });
    expect(masterCell('name', null)).toEqual({ type: 'empty', text: '—' });
  });
});

describe('describeConfirmBand', () => {
  const rows = [
    row('icon', 'willReflect'),
    row('cover', 'masterHasValue'),
    row('links', 'willAdd', 1),
    row('name', 'same'),
    row('description', 'notReflected')
  ];

  it('反映するものを並べ、リンクは件数を添える', () => {
    expect(describeConfirmBand(rows, 'ICHIZEN-RYUU', 0)).toBe(
      '確定すると、アイコンとリンク 1 件を「ICHIZEN-RYUU」へ反映します。'
    );
  });

  it('成人向けも反映する項目として帯の一文に入る', () => {
    expect(describeConfirmBand([row('adult', 'willReflect')], 'A', 0)).toBe(
      '確定すると、成人向けを「A」へ反映します。'
    );
    expect(describeConfirmBand([row('adult', 'masterHasValue')], 'A', 0)).toBe(
      '確定しても、プロフィールに反映するものはありません。'
    );
  });

  it('3 つ以上は読点でつなぐ', () => {
    const r = [row('icon', 'willReflect'), row('cover', 'willReflect'), row('links', 'willAdd', 2)];
    expect(describeConfirmBand(r, 'A', 0)).toBe(
      '確定すると、アイコン、カバーとリンク 2 件を「A」へ反映します。'
    );
  });

  it('未登録のプランがあれば追記する', () => {
    expect(describeConfirmBand(rows, 'A', 3)).toBe(
      '確定すると、アイコンとリンク 1 件を「A」へ反映します。届いたプラン 3 件もマスタに登録します。'
    );
  });

  it('反映するものが無いとき', () => {
    expect(describeConfirmBand([row('name', 'same')], 'A', 0)).toBe(
      '確定しても、プロフィールに反映するものはありません。'
    );
    expect(describeConfirmBand([], 'A', 2)).toBe(
      '確定しても、プロフィールに反映するものはありません。届いたプラン 2 件もマスタに登録します。'
    );
  });

  it('プロフィールが無い人（rows が null）はプランの文だけ', () => {
    expect(describeConfirmBand(null, 'A', 2)).toBe(
      '確定すると、届いたプラン 2 件をマスタに登録します。'
    );
    expect(describeConfirmBand(null, 'A', 0)).toBe('');
  });

  it('マスタのクリエイター未選択は、選ぶか作るよう案内する', () => {
    expect(describeConfirmBand([row('icon', 'afterMapping')], null, 0)).toBe(MISSING_CREATOR_HINT);
    expect(MISSING_CREATOR_HINT).toBe('先にマスタのクリエイターを選ぶか作ってください。');
  });

  it('プロフィールが無くプランだけの人も、未選択なら案内（確定できないので登録の文は出さない）', () => {
    expect(describeConfirmBand(null, null, 2)).toBe(MISSING_CREATOR_HINT);
    expect(describeConfirmBand(null, null, 0)).toBe('');
  });
});
