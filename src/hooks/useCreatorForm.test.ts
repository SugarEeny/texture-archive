import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useCreatorForm } from './useCreatorForm';
import type { MasterData } from '../services/api';

function makeMasterData(creatorTypes: { id: string; name: string }[]): MasterData {
  return { creatorTypes } as unknown as MasterData;
}

describe('useCreatorForm - newCreatorRole のデフォルト', () => {
  it('masterData に author が存在する場合、先頭でなくても author になる', async () => {
    // author が先頭でないケースで「先頭フォールバック」と区別する
    const masterData = makeMasterData([
      { id: 'illust', name: 'イラスト' },
      { id: 'author', name: '作者' }
    ]);
    const { result } = renderHook(() => useCreatorForm(masterData));
    // useEffect の適用を待つ
    await act(async () => {});
    expect(result.current.newCreatorRole).toBe('author');
  });

  it('masterData に author が存在しない場合、先頭の creatorType になる', async () => {
    const masterData = makeMasterData([
      { id: 'scenario', name: 'シナリオ' },
      { id: 'illust', name: 'イラスト' }
    ]);
    const { result } = renderHook(() => useCreatorForm(masterData));
    await act(async () => {});
    expect(result.current.newCreatorRole).toBe('scenario');
  });

  it('masterData が null の場合、newCreatorRole は空文字のまま', async () => {
    const { result } = renderHook(() => useCreatorForm(null));
    await act(async () => {});
    expect(result.current.newCreatorRole).toBe('');
  });
});

describe('useCreatorForm - addCreatorPerson（候補から選ぶ）', () => {
  const masterData = makeMasterData([
    { id: 'author', name: '作者' },
    { id: 'illust', name: 'イラスト' }
  ]);

  async function setup() {
    const { result } = renderHook(() => useCreatorForm(masterData));
    // 既定ロール（author）の初期化を待つ
    await act(async () => {});
    return result;
  }

  it('候補から選ぶと id 付きの CreatorEntry が積まれる', async () => {
    const result = await setup();
    act(() => {
      result.current.addCreatorPerson({ id: 7, name: '太郎', distinguishingText: null });
    });
    expect(result.current.creators).toEqual([
      { id: 7, name: '太郎', roleId: 'author', distinguishingText: undefined }
    ]);
  });

  it('識別テキストも一緒に保持する', async () => {
    const result = await setup();
    act(() => {
      result.current.addCreatorPerson({ id: 7, name: '太郎', distinguishingText: 'サークルA' });
    });
    expect(result.current.creators[0].distinguishingText).toBe('サークルA');
  });

  it('同名別人（name が同じで id が違う）は2人とも追加できる', async () => {
    const result = await setup();
    act(() => {
      result.current.addCreatorPerson({ id: 7, name: '太郎', distinguishingText: 'サークルA' });
    });
    act(() => {
      result.current.addCreatorPerson({ id: 8, name: '太郎', distinguishingText: 'サークルB' });
    });
    expect(result.current.creators.map((c) => c.id)).toEqual([7, 8]);
  });

  it('同じ人・同じ役割の重複は id 一致で弾く', async () => {
    const result = await setup();
    act(() => {
      result.current.addCreatorPerson({ id: 7, name: '太郎', distinguishingText: null });
    });
    act(() => {
      result.current.addCreatorPerson({ id: 7, name: '太郎', distinguishingText: null });
    });
    expect(result.current.creators).toHaveLength(1);
  });

  it('同じ人でも役割が違えば追加できる', async () => {
    const result = await setup();
    act(() => {
      result.current.addCreatorPerson({ id: 7, name: '太郎', distinguishingText: null });
    });
    act(() => {
      result.current.setNewCreatorRole('illust');
    });
    act(() => {
      result.current.addCreatorPerson({ id: 7, name: '太郎', distinguishingText: null });
    });
    expect(result.current.creators.map((c) => c.roleId)).toEqual(['author', 'illust']);
  });

  it('入力中の名前は追加後にクリアされる', async () => {
    const result = await setup();
    act(() => {
      result.current.setNewCreatorName('太');
    });
    act(() => {
      result.current.addCreatorPerson({ id: 7, name: '太郎', distinguishingText: null });
    });
    expect(result.current.newCreatorName).toBe('');
  });
});

describe('useCreatorForm - 重複判定（手入力と候補選択の混在）', () => {
  const masterData = makeMasterData([{ id: 'author', name: '作者' }]);

  async function setup() {
    const { result } = renderHook(() => useCreatorForm(masterData));
    await act(async () => {});
    return result;
  }

  it('addCreatorByName は従来どおり id: null で積む', async () => {
    const result = await setup();
    act(() => {
      result.current.addCreatorByName('太郎');
    });
    expect(result.current.creators).toEqual([{ id: null, name: '太郎', roleId: 'author' }]);
  });

  it('手入力（id なし）同士は従来どおり name で重複を弾く', async () => {
    const result = await setup();
    act(() => {
      result.current.addCreatorByName('太郎');
    });
    act(() => {
      result.current.addCreatorByName('太郎');
    });
    expect(result.current.creators).toHaveLength(1);
  });

  it('手入力の後に同名の候補を選んでも追加しない（名前解決で同一人物に化けうるため）', async () => {
    const result = await setup();
    act(() => {
      result.current.addCreatorByName('太郎');
    });
    act(() => {
      result.current.addCreatorPerson({ id: 7, name: '太郎', distinguishingText: null });
    });
    expect(result.current.creators).toEqual([{ id: null, name: '太郎', roleId: 'author' }]);
  });

  it('候補選択の後に同名を手入力しても追加しない', async () => {
    const result = await setup();
    act(() => {
      result.current.addCreatorPerson({ id: 7, name: '太郎', distinguishingText: null });
    });
    act(() => {
      result.current.addCreatorByName('太郎');
    });
    expect(result.current.creators).toHaveLength(1);
    expect(result.current.creators[0].id).toBe(7);
  });

  it('addCreator（入力欄からの追加）も同じ重複判定に従う', async () => {
    const result = await setup();
    act(() => {
      result.current.addCreatorPerson({ id: 7, name: '太郎', distinguishingText: null });
    });
    act(() => {
      result.current.setNewCreatorName('太郎');
    });
    act(() => {
      result.current.addCreator();
    });
    expect(result.current.creators).toHaveLength(1);
  });
});
