import { useState, useCallback, useEffect } from 'react';
import type { MasterData } from '../services/api';

export interface CreatorEntry {
  id: number | null;
  name: string;
  roleId: string;
  distinguishingText?: string;
}

/** 候補から選んだ人物。id が確定しているので同名別人を区別できる */
export interface CreatorPerson {
  id: number;
  name: string;
  distinguishingText: string | null;
}

type CreatorLike = { id: number | null; name: string; roleId: string };

/**
 * 同一役割内での重複判定。
 * - 両方 id が確定していれば **id** で見る（同名別人を2人とも登録できるようにするため）
 * - どちらかが手入力（id なし）なら **name** で見る。手入力はサーバ側の名前解決で
 *   同名の既存作者に化けうるため、同名が既にいるなら二重登録として弾く
 */
export function isDuplicateCreator(
  creators: readonly CreatorLike[],
  candidate: CreatorLike
): boolean {
  return creators.some((c) => {
    if (c.roleId !== candidate.roleId) return false;
    if (c.id != null && candidate.id != null) return c.id === candidate.id;
    return c.name === candidate.name;
  });
}

export function useCreatorForm(masterData: MasterData | null) {
  const [creators, setCreators] = useState<CreatorEntry[]>([]);
  const [newCreatorName, setNewCreatorName] = useState('');
  const [newCreatorRole, setNewCreatorRole] = useState('');

  useEffect(() => {
    if (masterData && masterData.creatorTypes.length > 0 && !newCreatorRole) {
      // 'author'（作者）を優先選択、なければ先頭にフォールバック
      const author = masterData.creatorTypes.find((ct) => ct.id === 'author');
      // eslint-disable-next-line react-hooks/set-state-in-effect -- マスタデータ到着後の既定ロール初期化
      setNewCreatorRole(author?.id ?? masterData.creatorTypes[0].id);
    }
  }, [masterData, newCreatorRole]);

  /** 手入力の名前を1件積む。id はサーバ側の名前解決に委ねるため null */
  const addByName = useCallback(
    (name: string) => {
      const trimmed = name.trim();
      if (!trimmed || !newCreatorRole) return;
      const candidate: CreatorEntry = { id: null, name: trimmed, roleId: newCreatorRole };
      if (isDuplicateCreator(creators, candidate)) return;
      setCreators((prev) => [...prev, candidate]);
      setNewCreatorName('');
    },
    [newCreatorRole, creators]
  );

  const addCreator = useCallback(() => {
    addByName(newCreatorName);
  }, [addByName, newCreatorName]);

  const addCreatorByName = useCallback((name: string) => addByName(name), [addByName]);

  /** 候補から選んだとき。id が確定しているので同名別人を区別できる */
  const addCreatorPerson = useCallback(
    (person: CreatorPerson) => {
      const trimmed = person.name.trim();
      if (!trimmed || !newCreatorRole) return;
      const candidate: CreatorEntry = {
        id: person.id,
        name: trimmed,
        roleId: newCreatorRole,
        distinguishingText: person.distinguishingText ?? undefined
      };
      if (isDuplicateCreator(creators, candidate)) return;
      setCreators((prev) => [...prev, candidate]);
      setNewCreatorName('');
    },
    [newCreatorRole, creators]
  );

  const removeCreator = useCallback((index: number) => {
    setCreators((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const resetCreators = useCallback(() => {
    setCreators([]);
    setNewCreatorName('');
  }, []);

  return {
    creators,
    setCreators,
    newCreatorName,
    setNewCreatorName,
    newCreatorRole,
    setNewCreatorRole,
    addCreator,
    addCreatorByName,
    addCreatorPerson,
    removeCreator,
    resetCreators
  };
}
