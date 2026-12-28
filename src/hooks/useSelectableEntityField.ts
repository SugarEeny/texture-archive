import { useCallback, useMemo, useState } from 'react';

/**
 * 「名前テキスト + 候補から選んだときだけ確定する id」の対を扱うフィールド。
 *
 * 生セッター（名前だけ / id だけを書き換える経路）は**意図的に公開しない**。
 * 名前と id がバラバラに動けると「画面には B が出ているのに保存されるのは A」が起きるため、
 * 状態遷移を setName / select / reset の3本に閉じる。
 */
export interface SelectableEntityField {
  name: string;
  id: number | null;
  /** テキストを手で編集する。**id を捨てる**（画面と保存内容の食い違いを防ぐ要） */
  setName: (value: string) => void;
  /** 候補から選ぶ。名前と id を対でセットする */
  select: (person: { id: number; name: string }) => void;
  /** 名前と id を対で戻す（初期値の適用 / resetField 用） */
  reset: (name: string, id: number | null) => void;
}

/**
 * 候補選択つきエンティティ名フィールドの状態を作る。
 *
 * @param initialName 初期の名前（既定は空文字）
 * @param initialId 初期の id（既定は null = 未確定）
 */
export function useSelectableEntityField(
  initialName: string = '',
  initialId: number | null = null
): SelectableEntityField {
  const [name, setNameRaw] = useState(initialName);
  const [id, setId] = useState<number | null>(initialId);

  // テキストが手で編集されたら id を捨てる。
  // 残すと「画面には B が出ているのに保存されるのは A」になる
  const setName = useCallback((value: string) => {
    setNameRaw(value);
    setId(null);
  }, []);

  // 候補から選んだときだけ id が確定する
  const select = useCallback((person: { id: number; name: string }) => {
    setNameRaw(person.name);
    setId(person.id);
  }, []);

  // 初期値の復元 / 単一フィールドの取り消し。名前と id は必ず対で戻す
  const reset = useCallback((nextName: string, nextId: number | null) => {
    setNameRaw(nextName);
    setId(nextId);
  }, []);

  return useMemo(() => ({ name, id, setName, select, reset }), [name, id, setName, select, reset]);
}

/**
 * 初期値からの変更有無を判定する純粋関数。
 *
 * 名前が同じでも id だけ変わる（同名別人への差し替え）ケースを拾うため、
 * 名前と id の**どちらか**が違えば変更ありとする。
 * Edit 系フックは複数フィールドをまとめて `modifiedFields` に組み立てるため、
 * フックの中に隠さず関数として切り出している。
 */
export function isEntityFieldModified(
  field: Pick<SelectableEntityField, 'name' | 'id'>,
  initialName: string,
  initialId: number | null
): boolean {
  return field.name !== initialName || field.id !== initialId;
}
