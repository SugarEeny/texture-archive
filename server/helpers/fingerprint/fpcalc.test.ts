// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { resolveFpcalcPath, runFpcalc } from './fpcalc';

describe('resolveFpcalcPath', () => {
  it('FPCALC_PATH があればそれを使う', () => {
    expect(resolveFpcalcPath({ FPCALC_PATH: '/opt/bin/fpcalc' })).toBe('/opt/bin/fpcalc');
  });

  it('無ければ PATH 上の fpcalc に任せる', () => {
    // Docker では apk add chromaprint が /usr/bin/fpcalc を置く。
    // 既存の FFMPEG_PATH と同じ解決の形にしておく
    expect(resolveFpcalcPath({})).toBe('fpcalc');
  });

  it('空文字は指定なしとして扱う', () => {
    expect(resolveFpcalcPath({ FPCALC_PATH: '' })).toBe('fpcalc');
  });
});

describe('runFpcalc', () => {
  const okOutput = 'DURATION=478\nFINGERPRINT=1,2,3\n';

  it('指紋を返す', async () => {
    const r = await runFpcalc('/x/a.mp3', 120, async () => ({ ok: true, stdout: okOutput }));
    expect(r).toEqual({ durationSec: 478, words: [1, 2, 3] });
  });

  it('raw と length とファイルパスを渡す', async () => {
    let seen: string[] = [];
    await runFpcalc('/x/a.mp3', 120, async (args) => {
      seen = args;
      return { ok: true, stdout: okOutput };
    });
    expect(seen).toEqual(['-raw', '-length', '120', '/x/a.mp3']);
  });

  it('ERROR 出力なら null（fpcalc はエラーでも exit 0 を返す）', async () => {
    const r = await runFpcalc('/x/missing.mp3', 120, async () => ({
      ok: true,
      stdout: 'ERROR: Could not open the input file (No such file or directory)'
    }));
    expect(r).toBeNull();
  });

  it('起動できなければ null（バイナリが無い環境では音声指紋だけ静かに無効化する）', async () => {
    const r = await runFpcalc('/x/a.mp3', 120, async () => ({ ok: false, stdout: '' }));
    expect(r).toBeNull();
  });

  it('実行が投げても null（他の判定軸で動き続ける）', async () => {
    const r = await runFpcalc('/x/a.mp3', 120, async () => {
      throw new Error('ENOENT');
    });
    expect(r).toBeNull();
  });

  it('壊れた出力なら null', async () => {
    const r = await runFpcalc('/x/a.mp3', 120, async () => ({
      ok: true,
      stdout: 'DURATION=1\nFINGERPRINT=1,abc,3\n'
    }));
    expect(r).toBeNull();
  });
});
