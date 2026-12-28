import type { ReactNode } from 'react';
import { MasterDataContext, type MasterDataContextValue } from '../contexts/MasterContext';
import { EntitySuggestionsContext } from '../contexts/EntitySuggestionsContext';
import type { ContentType, EntitySuggestionItem } from '../services/api';

interface MakeSuggestionOptions {
  /** 作品形式を問わない総使用件数。未指定なら countsByContentType の合計 */
  totalCount?: number;
  /** contentTypeId → 件数。0件の形式はキーごと持たない */
  countsByContentType?: Record<string, number>;
  distinguishingText?: string | null;
  iconPath?: string | null;
  /** series 候補のみ使う代表作品サムネ URL */
  imageUrl?: string | null;
  /** この候補を指す別名。未指定なら空配列（大半のテストは別名を気にしない） */
  aliases?: string[];
}

/** 候補サジェスト1件を組み立てるテスト用ファクトリ */
export function makeEntitySuggestion(
  id: number,
  name: string,
  options: MakeSuggestionOptions = {}
): EntitySuggestionItem {
  const countsByContentType = options.countsByContentType ?? {};
  const totalCount =
    options.totalCount ?? Object.values(countsByContentType).reduce((sum, n) => sum + n, 0);
  return {
    id,
    name,
    distinguishingText: options.distinguishingText ?? null,
    iconPath: options.iconPath ?? null,
    imageUrl: options.imageUrl ?? null,
    totalCount,
    countsByContentType,
    aliases: options.aliases ?? []
  };
}

const emptyMasterData: MasterDataContextValue = {
  contentTypes: [],
  archiveTypes: [],
  archiveTypeAssignments: [],
  maturityRatings: [],
  creatorTypes: [],
  platforms: [],
  creatorsWithId: [],
  isLoaded: true,
  refresh: async () => {}
};

interface TestProviderProps {
  creators?: EntitySuggestionItem[];
  publishers?: EntitySuggestionItem[];
  series?: EntitySuggestionItem[];
  /** series の取得に成功したか。既定は true（既存テストの前提を変えない） */
  seriesLoaded?: boolean;
  /** 人物・出版社の候補の取得に成功したか。既定は true（既存テストの前提を変えない） */
  isLoaded?: boolean;
  /** 区切り見出し（「〇〇での実績なし」）の名前解決に使う */
  contentTypes?: ContentType[];
  children: ReactNode;
}

/**
 * 候補パネルが依存する2つの Context（候補ランキング / マスタ）をまとめて張るテスト用 Provider。
 * 実アプリでは候補ランキングは Add / Edit Shell が、マスタは main.tsx が張っている。
 */
export function EntitySuggestionsTestProvider({
  creators = [],
  publishers = [],
  series = [],
  seriesLoaded = true,
  isLoaded = true,
  contentTypes = [],
  children
}: TestProviderProps) {
  return (
    <MasterDataContext.Provider value={{ ...emptyMasterData, contentTypes }}>
      <EntitySuggestionsContext.Provider
        value={{
          creators,
          publishers,
          series,
          isLoaded,
          seriesLoaded,
          refresh: async () => {}
        }}
      >
        {children}
      </EntitySuggestionsContext.Provider>
    </MasterDataContext.Provider>
  );
}
