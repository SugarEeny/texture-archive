// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { resolveAppVersion } from './appVersion';

const noGit = () => null;

describe('resolveAppVersion', () => {
  it('ビルドの引数で渡されたタグとコミットを使う（Docker のビルドには git が無い）', () => {
    expect(resolveAppVersion({ APP_VERSION: 'v0.1.0', APP_COMMIT: '6a2bbf9187aa' }, noGit)).toEqual(
      { version: 'v0.1.0', commit: '6a2bbf91' }
    );
  });

  it('ブランチ名など、版の形でないものは版として扱わない', () => {
    expect(resolveAppVersion({ APP_VERSION: 'develop', APP_COMMIT: '6a2bbf91' }, noGit)).toEqual({
      version: '',
      commit: '6a2bbf91'
    });
  });

  it('引数が無い・空なら git から読む', () => {
    const git = (args: readonly string[]) =>
      args[0] === 'describe' ? 'v1.2.3\n' : 'abcdef0123456789\n';
    expect(resolveAppVersion({ APP_VERSION: '', APP_COMMIT: '' }, git)).toEqual({
      version: 'v1.2.3',
      commit: 'abcdef01'
    });
  });

  it('引数も git も無ければ、どちらも空', () => {
    expect(resolveAppVersion({}, noGit)).toEqual({ version: '', commit: '' });
  });
});
