import type { PrismaClient } from './prismaClient';
import {
  computeCardProgress,
  type CardProgressFile,
  type CardProgressRecord
} from './contentMapper/cardProgress';
import { computeTotalPages } from './viewerPaging';

export interface VariantGroupMember {
  id: number;
  title: string;
  label: string | null;
  contentTypeId: string;
  thumbnailUrl: string | null;
  isMain: boolean;
  /** 視聴制限の判定に使う（バリアントは where で絞れないため呼び出し側でフィルタする） */
  maturityRatingId: string | null;
  /** withFiles 指定時のみ。formatContentDetail と同じ computeTotalPages の結果 */
  totalPages?: number;
  /** withFiles 指定時のみ。参照の解決が範囲とファイル名を確かめるために使う */
  files?: { fileIndex: number; fileName: string | null; originalName: string | null }[];
}

export type MemberRow = {
  id: number;
  title: string;
  label: string | null;
  contentTypeId: string;
  thumbnailPath: string | null;
  maturityRatingId: string | null;
};

export const MEMBER_SELECT = {
  id: true,
  title: true,
  label: true,
  contentTypeId: true,
  thumbnailPath: true,
  maturityRatingId: true
} as const;

export const toMember = (row: MemberRow, isMain: boolean): VariantGroupMember => ({
  id: row.id,
  title: row.title,
  label: row.label,
  contentTypeId: row.contentTypeId,
  thumbnailUrl: row.thumbnailPath ? `/api/media/${row.id}/thumbnail` : null,
  isMain,
  maturityRatingId: row.maturityRatingId
});

/** 一覧カード用: 進捗/ファイル情報を含めたバリアントメンバー行 */
export type CardVariantRow = MemberRow & {
  contentFiles: CardProgressFile[];
  contentProgress: CardProgressRecord[];
};

export const CARD_VARIANT_SELECT = {
  ...MEMBER_SELECT,
  contentFiles: true,
  contentProgress: true
} as const;

/**
 * 一覧カードのバリアント切替UI用: サムネ等の基本情報 + 進捗・ファイル一覧を合成したメンバーを返す。
 * viewer 用の toMember/MEMBER_SELECT は進捗を必要としないため据え置き、カード専用に別関数として追加する。
 */
export function toCardVariantMember(row: CardVariantRow, isMain: boolean) {
  const progress = computeCardProgress(row.contentFiles, row.contentProgress, row.contentTypeId);
  return {
    ...toMember(row, isMain),
    ...progress
  };
}

const FILE_MEMBER_SELECT = {
  ...MEMBER_SELECT,
  path: true,
  contentFiles: {
    select: { fileIndex: true, fileName: true, originalName: true, length: true },
    orderBy: { fileIndex: 'asc' }
  }
} as const;

type FileMemberRow = MemberRow & {
  path: string | null;
  contentFiles: {
    fileIndex: number;
    fileName: string | null;
    originalName: string | null;
    length: number | null;
  }[];
};

const toFileMember = (row: FileMemberRow, isMain: boolean): VariantGroupMember => ({
  ...toMember(row, isMain),
  totalPages: computeTotalPages({
    contentTypeId: row.contentTypeId,
    path: row.path,
    contentFiles: row.contentFiles
  }),
  files: row.contentFiles.map((f) => ({
    fileIndex: f.fileIndex,
    fileName: f.fileName,
    originalName: f.originalName
  }))
});

export interface BuildVariantGroupOptions {
  /** true の時だけ各メンバーにページ数とファイルを載せる（詳細専用。余計な列を引かない） */
  withFiles?: boolean;
}

/**
 * 指定 content が所属するバリアントグループ全メンバーを返す。
 * - content が本体（parentContentId=null）の場合: 本体 + 全 childVariants
 * - content が子（parentContentId!=null）の場合: 本体 + 本体の childVariants
 * - バリアントが 0 件の場合（本体のみ）は [] を返す（切替UI非表示）
 * soft-deleted（deletedAt!=null）のメンバーは除外する。
 */
export async function buildVariantGroup(
  db: PrismaClient,
  content: { id: number; parentContentId: number | null },
  options: BuildVariantGroupOptions = {}
): Promise<VariantGroupMember[]> {
  const anchorId = content.parentContentId ?? content.id;

  if (options.withFiles) {
    const anchor = await db.content.findUnique({
      where: { id: anchorId },
      select: {
        ...FILE_MEMBER_SELECT,
        childVariants: {
          where: { deletedAt: null },
          select: FILE_MEMBER_SELECT,
          orderBy: { id: 'asc' }
        }
      }
    });
    if (!anchor || anchor.childVariants.length === 0) return [];
    return [toFileMember(anchor, true), ...anchor.childVariants.map((v) => toFileMember(v, false))];
  }

  const anchor = await db.content.findUnique({
    where: { id: anchorId },
    select: {
      ...MEMBER_SELECT,
      childVariants: {
        where: { deletedAt: null },
        select: MEMBER_SELECT,
        orderBy: { id: 'asc' }
      }
    }
  });

  if (!anchor || anchor.childVariants.length === 0) return [];

  return [toMember(anchor, true), ...anchor.childVariants.map((v) => toMember(v, false))];
}
