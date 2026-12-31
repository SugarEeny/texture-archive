import type { CreatorWithUsage, MasterData } from '@/services/api';
import type { MasterFilterDef } from '../types';

/**
 * クリエイター一覧の絞り込み条件定義。
 * キー順・文言はアートボード（Idea2-Light のドロワー）に合わせる:
 * 役割 → 別名 → 外部リンク → アイコン → 区別用テキスト → 成人向け → 未使用のみ。
 */
export function buildCreatorFilterDefs(
  creatorTypes: MasterData['creatorTypes'],
  labelsReady: boolean
): MasterFilterDef<CreatorWithUsage>[] {
  return [
    {
      kind: 'multi',
      key: 'roles',
      label: '役割',
      options: creatorTypes.map((t) => ({ id: t.id, label: t.name })),
      resolveLabel: (id) => creatorTypes.find((t) => t.id === id)?.name ?? null,
      valuesOf: (c) => c.roleIds,
      allowMatchAll: true,
      labelsReady
    },
    {
      kind: 'presence',
      key: 'alias',
      label: '別名',
      has: (c) => c.aliases.length > 0
    },
    {
      kind: 'presence',
      key: 'links',
      label: '外部リンク',
      has: (c) => c.links.length > 0
    },
    {
      kind: 'presence',
      key: 'icon',
      label: 'アイコン',
      has: (c) => c.iconPath !== null
    },
    {
      kind: 'presence',
      key: 'distinguishing',
      label: '区別用テキスト',
      // creatorDisplayLabel（src/utils/creatorDisplayLabel.ts）と同じ規則:
      // 空白だけの区別用テキストは「無い」扱いにする
      has: (c) => Boolean(c.distinguishingText?.trim())
    },
    {
      kind: 'choice',
      key: 'adult',
      label: '成人向け',
      options: [
        { id: 'yes', label: 'あり' },
        { id: 'no', label: 'なし' },
        { id: 'unset', label: '未設定' }
      ],
      valueOf: (c) => (c.adult === null ? 'unset' : c.adult ? 'yes' : 'no')
    },
    {
      kind: 'only',
      key: 'unused',
      label: '未使用のみ',
      test: (c) => c.usageCount === 0
    }
  ];
}
