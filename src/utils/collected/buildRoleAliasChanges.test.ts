import { describe, expect, it } from 'vitest';
import type { ExtractedCreator } from '../fileMetadata/types';
import { buildRoleAliasChanges, toRememberItems } from './buildRoleAliasChanges';

const creator = (sourceRole: string, roleId?: string | null): ExtractedCreator => ({
  name: '誰か',
  sourceRole,
  roleId
});

describe('buildRoleAliasChanges', () => {
  it('チェックした行で役割を選んだものだけを出す', () => {
    const changes = buildRoleAliasChanges(
      [creator('原作', null), creator('作画', null), creator('CV', null)],
      ['author', 'illust', ''],
      [true, false, true]
    );
    expect(changes).toEqual([{ sourceRole: '原作', from: null, to: 'author' }]);
  });

  it('対応表に無い表記（roleId null / undefined）は新規（from null）', () => {
    const changes = buildRoleAliasChanges(
      [creator('原作', null), creator('作画', undefined)],
      ['author', 'illust'],
      [true, true]
    );
    expect(changes.map((c) => c.from)).toEqual([null, null]);
  });

  it('対応表と違う役割を選んだら変更（from に既知の id）', () => {
    const changes = buildRoleAliasChanges([creator('作画', 'author')], ['illust'], [true]);
    expect(changes).toEqual([{ sourceRole: '作画', from: 'author', to: 'illust' }]);
  });

  it('対応表と同じ役割なら出さない', () => {
    expect(buildRoleAliasChanges([creator('作画', 'illust')], ['illust'], [true])).toEqual([]);
  });

  // 空文字は鍵にならない（サーバも min(1) で弾く）
  it('空の表記は出さない', () => {
    expect(buildRoleAliasChanges([creator('   ', null)], ['author'], [true])).toEqual([]);
  });

  // サーバの normalizeSourceRole と同じ規則で同一視する。ここが違うと「覚えた」はずの
  // 表記が次の採録で未割当のまま出る
  it('同一表記の同一視は trim + NFC のみ（サーバの normalizeSourceRole と同じ規則）で後勝ち', () => {
    const nfd = 'プロデュース'.normalize('NFD');
    const nfc = 'プロデュース'.normalize('NFC');
    expect(nfd).not.toBe(nfc);

    const changes = buildRoleAliasChanges(
      [creator(` ${nfd} `, null), creator(nfc, null)],
      ['author', 'music'],
      [true, true]
    );
    expect(changes).toEqual([{ sourceRole: nfc, from: null, to: 'music' }]);
  });

  it('大小は畳まない（CV と cv は別の 2 件）', () => {
    const changes = buildRoleAliasChanges(
      [creator('CV', null), creator('cv', null)],
      ['voice', 'voice'],
      [true, true]
    );
    expect(changes.map((c) => c.sourceRole)).toEqual(['CV', 'cv']);
  });

  it('送る表記は trim 済みの原表記', () => {
    const changes = buildRoleAliasChanges([creator('  原作 / 構成  ', null)], ['author'], [true]);
    expect(changes[0].sourceRole).toBe('原作 / 構成');
  });

  // 同じ表記の後の行が「対応表どおり」なら、先の行の変更も取り消す（人の最後の判断を採る）
  it('後の行が対応表と同じなら先の変更を取り消す', () => {
    const changes = buildRoleAliasChanges(
      [creator('作画', 'illust'), creator('作画', 'illust')],
      ['author', 'illust'],
      [true, true]
    );
    expect(changes).toEqual([]);
  });
});

describe('toRememberItems', () => {
  it('remember の items 形（platformId / sourceRole / creatorTypeId）へ写す', () => {
    const items = toRememberItems(
      [
        { sourceRole: '原作', from: null, to: 'author' },
        { sourceRole: '作画', from: 'author', to: 'illust' }
      ],
      3
    );
    expect(items).toEqual([
      { platformId: 3, sourceRole: '原作', creatorTypeId: 'author' },
      { platformId: 3, sourceRole: '作画', creatorTypeId: 'illust' }
    ]);
  });
});
