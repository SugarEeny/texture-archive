import type { ComponentType } from 'react';
import type { LucideIcon } from 'lucide-react';

/** ナビの中の項目。URL の `?section=` に入る単位 */
export interface SettingsEntry {
  /** 自分の画面を持たない項目では、移動先の節（SettingsSection）の id と同じにする */
  id: string;
  label: string;
  /** サーバー全体の設定。変更はサーバー側でも requireAdmin で拒否される */
  adminOnly?: boolean;
  /** 自分の画面を持つ項目だけが指定する。無ければカテゴリの画面の中の節へ移動する */
  Panel?: ComponentType;
}

export interface SettingsCategory {
  id: string;
  label: string;
  icon: LucideIcon;
  /** 項目をまとめて 1 枚に並べる画面。すべての項目が自分の画面を持つなら要らない */
  Panel?: ComponentType;
  entries: SettingsEntry[];
}

export interface SettingsView {
  /** 画面の同一性。変わったら中身を作り直して一番上から見せる */
  key: string;
  entryId: string;
  title: string;
  eyebrow: string | null;
  Panel: ComponentType;
  /** 画面の中で移動する先の節。null なら一番上 */
  anchorId: string | null;
  /** 開いたことを目立たせて示す節。画面の題だけで分かるときと、場所を選んでいないときは null */
  flashId: string | null;
}

const Nothing = () => null;

/** 権限で見えない項目と、項目が無くなったカテゴリを落とす（認可の実体はサーバー側） */
export function visibleSettingsCategories(
  categories: SettingsCategory[],
  isAdmin: boolean
): SettingsCategory[] {
  if (isAdmin) return categories;
  return categories
    .map((c) => ({ ...c, entries: c.entries.filter((e) => !e.adminOnly) }))
    .filter((c) => c.entries.length > 0);
}

/** 項目の id を、開く画面と移動先へ変える。知らない id・見えない id は先頭の項目として扱う */
export function resolveSettingsView(
  categories: SettingsCategory[],
  entryId: string | null
): SettingsView {
  const category = categories.find((c) => c.entries.some((e) => e.id === entryId)) ?? categories[0];
  const index = Math.max(
    0,
    category.entries.findIndex((e) => e.id === entryId)
  );
  const entry = category.entries[index];
  if (entry.Panel) {
    return {
      key: entry.id,
      entryId: entry.id,
      title: entry.label,
      eyebrow: category.label,
      Panel: entry.Panel,
      anchorId: null,
      flashId: null
    };
  }
  return {
    key: category.id,
    entryId: entry.id,
    title: category.label,
    eyebrow: null,
    Panel: category.Panel ?? Nothing,
    anchorId: index === 0 ? null : entry.id,
    flashId: entry.id === entryId && category.entries.length > 1 ? entry.id : null
  };
}
