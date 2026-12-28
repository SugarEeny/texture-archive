import { describe, expect, it } from 'vitest';
import { resolveCreatorRoles } from './resolveCreatorRoles';

const AUDIO = {
  source: 'audio' as const,
  creators: [
    { name: '花子', sourceRole: 'artist' },
    { name: '太郎', sourceRole: 'composer' }
  ]
};

describe('resolveCreatorRoles', () => {
  // 同じ artist タグでも、ボイス作品なら演者・音楽作品なら演奏者を指す
  it('作品形式を変えると演者の役割が変わる', () => {
    expect(resolveCreatorRoles(AUDIO, 'voice', undefined)).toEqual(['voice', 'music']);
    expect(resolveCreatorRoles(AUDIO, 'audio', undefined)).toEqual(['music', 'music']);
  });

  it('作品形式に依らない出所は形式を変えても動かない', () => {
    const comic = {
      source: 'comicinfo' as const,
      creators: [
        { name: '山田', sourceRole: 'Writer' },
        { name: '鈴木', sourceRole: 'Penciller' }
      ]
    };
    expect(resolveCreatorRoles(comic, 'manga', undefined)).toEqual(['author', 'illust']);
    expect(resolveCreatorRoles(comic, 'cg', undefined)).toEqual(['author', 'illust']);
  });

  // マスタは環境によって入れ替わる。存在しない id を初期値にすると Select が空になる
  it('マスタに無い役割は作者へ丸める', () => {
    expect(resolveCreatorRoles(AUDIO, 'voice', ['author', 'music'])).toEqual(['author', 'music']);
  });

  it('作者もマスタに無ければ先頭の役割へ落とす', () => {
    expect(resolveCreatorRoles(AUDIO, 'voice', ['illust'])).toEqual(['illust', 'illust']);
  });

  it('マスタ一覧を渡さないときは丸めない', () => {
    expect(resolveCreatorRoles(AUDIO, 'voice', undefined)).toEqual(['voice', 'music']);
  });
});

// 採録レーン: 役割はサーバの対応表で引いた roleId を使い、roleMap を通さない
describe('resolveCreatorRoles - 採録レーン', () => {
  const MASTER = ['author', 'illust', 'voice'];
  const collected = (roleId: string | null) => ({
    source: 'collected' as const,
    creators: [{ name: '花子', sourceRole: 'イラスト', roleId }]
  });

  const cases: [string, string | null, string[] | undefined, string][] = [
    ['対応表で引けた id はそのまま', 'illust', MASTER, 'illust'],
    ['対応表に無い（null）は未割当', null, MASTER, ''],
    // マスタから消えた役割を作者にすり替えると、人が気付かないまま別の役割で保存される
    ['マスタから消えた id は作者へ倒さず未割当', 'colorist', MASTER, ''],
    ['マスタ一覧を渡さなければ id を検証しない', 'colorist', undefined, 'colorist']
  ];
  it.each(cases)('%s', (_label, roleId, creatorTypeIds, expected) => {
    expect(resolveCreatorRoles(collected(roleId), 'manga', creatorTypeIds)).toEqual([expected]);
  });

  it('roleId が undefined（ファイル由来）なら従来どおり roleMap を通す', () => {
    const comic = {
      source: 'comicinfo' as const,
      creators: [{ name: '鈴木', sourceRole: 'Penciller', roleId: undefined }]
    };
    expect(resolveCreatorRoles(comic, 'manga', MASTER)).toEqual(['illust']);
  });

  it('行ごとに独立で、入力と同じ順・同じ長さ', () => {
    const metadata = {
      source: 'collected' as const,
      creators: [
        { name: 'A', sourceRole: '原作', roleId: 'author' },
        { name: 'B', sourceRole: '謎の表記', roleId: null },
        { name: 'C', sourceRole: 'CV', roleId: 'voice' }
      ]
    };
    expect(resolveCreatorRoles(metadata, 'voice', MASTER)).toEqual(['author', '', 'voice']);
  });
});
