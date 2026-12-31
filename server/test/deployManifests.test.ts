// @vitest-environment node
/**
 * TrueNAS の画面に貼る YAML（deploy/truenas）・一般の Docker 用の compose（deploy/docker）と、イメージを作る GitHub Actions の食い違いを防ぐ。
 * どちらも手で書く設定ファイルで、ずれても型検査やほかのテストでは気付けず、NAS で貼って初めて落ちるため。
 * YAML のライブラリは直接の依存に無いので、テキストとして見る。
 */
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '../..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

const BASE = 'deploy/truenas/texture-archive.yaml';
const GPU = 'deploy/truenas/texture-archive-gpu.yaml';
const DOCKER = 'deploy/docker/compose.yaml';
const WORKFLOW = '.github/workflows/docker-publish.yml';

/** コメントと空行を除いた行（行末のコメントも落とす） */
function bodyLines(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.replace(/\s+#.*$/, '').trimEnd())
    .filter((l) => l.trim() !== '' && !l.trim().startsWith('#'));
}

describe('TrueNAS の画面に貼る YAML', () => {
  it.each([BASE, GPU])('%s は $・build・container_name を使わない', (file) => {
    // $ は画面の YAML で展開のされ方が分からない。build は NAS に元のコードが無い。
    // container_name は TrueNAS が付ける名前とぶつかり、移行中の CLI のスタックとも衝突する
    const body = bodyLines(read(file)).join('\n');
    expect(body).not.toContain('$');
    expect(body).not.toMatch(/^\s*build:/m);
    expect(body).not.toMatch(/^\s*container_name:/m);
  });

  it.each([BASE, GPU])('%s のイメージは GitHub Actions が作る名前', (file) => {
    const workflow = read(WORKFLOW);
    const images = [...read(file).matchAll(/image:\s*ghcr\.io\/sugareeny\/([a-z0-9-]+):/g)].map(
      (m) => m[1]
    );
    expect(images).toEqual(['texture-archive', 'texture-archive-tusd']);
    for (const name of images) expect(workflow).toContain(`- image: ${name}\n`);
  });

  it('GPU 版は通常版のすべての行を含み、足すのは GPU を渡す部分だけ', () => {
    const base = bodyLines(read(BASE));
    const gpu = bodyLines(read(GPU));
    for (const line of base) expect(gpu).toContain(line);
    const added = gpu.filter((l) => !base.includes(l)).map((l) => l.trim());
    expect(added).toEqual([
      'devices:',
      '- /dev/dri:/dev/dri',
      'group_add:',
      "- '107'",
      'environment:',
      '- TA_VAAPI_DEVICE=/dev/dri/renderD128'
    ]);
  });
});

describe('一般の Docker 用の compose', () => {
  const body = () => bodyLines(read(DOCKER));

  it('イメージは TrueNAS 版と同じで、手元でのビルドを求めない', () => {
    const images = (text: string) => [...text.matchAll(/image:\s*(\S+)/g)].map((m) => m[1]);
    expect(images(read(DOCKER))).toEqual(images(read(BASE)));
    expect(body().join('\n')).not.toMatch(/^\s*build:/m);
  });

  it('本体と tusd は、同じデータの場所を同じユーザーで使う', () => {
    // 違うと、tusd が書いたアップロードを本体が rename で移せない
    const pick = (pattern: RegExp) => body().filter((l) => pattern.test(l));
    for (const lines of [pick(/^\s*user:/), pick(/:\/app\/data/)]) {
      expect(lines).toHaveLength(2);
      expect(lines[0]).toBe(lines[1]);
    }
  });

  it('サービス名は、tusd の通知先と本体の中継先の既定に合わせる', () => {
    const services = body().flatMap((l) => l.match(/^ {2}([a-z-]+):$/)?.[1] ?? []);
    expect(services).toEqual(['texture-archive', 'tusd']);
  });
});

describe('イメージを作る GitHub Actions', () => {
  const workflow = read(WORKFLOW);
  const version = (JSON.parse(read('package.json')) as { version: string }).version;

  /** 「版をそろえる」の手順に書いたシェルを、そのまま動かす */
  function checkVersion(tag: string): number | null {
    const script = workflow
      .split(/- name: タグと package\.json の版をそろえる\n/)[1]
      .split(/run: \|\n/)[1]
      .split(/\n\n/)[0]
      .replace(/^ {10}/gm, '');
    return spawnSync('bash', ['-e', '-c', script], {
      cwd: root,
      env: { ...process.env, GITHUB_REF_NAME: tag }
    }).status;
  }

  it('タグが package.json の版と同じときだけ進む', () => {
    expect(checkVersion(`v${version}`)).toBe(0);
    expect(checkVersion('v999.0.0')).not.toBe(0);
    expect(checkVersion(version)).not.toBe(0);
  });

  it('package.json の版は SemVer で、package-lock.json と同じ', () => {
    expect(version).toMatch(/^\d+\.\d+\.\d+(-[0-9a-z.]+)?$/);
    const lock = JSON.parse(read('package-lock.json')) as {
      version: string;
      packages: Record<string, { version: string }>;
    };
    expect([lock.version, lock.packages[''].version]).toEqual([version, version]);
  });

  it('どのイメージも amd64 と arm64 を作り、両方できてから 1 つのタグにまとめる', () => {
    const [build, merge] = workflow.split(/^ {2}merge:\n/m);
    expect(build).toContain('image: [texture-archive, texture-archive-tusd]');
    expect(build).toContain('arch: [amd64, arm64]');
    expect(build).toContain('platforms: linux/${{ matrix.arch }}');
    // arm64 は同じ種類の機械で作る（エミュレーションだと何倍も遅い）
    expect(build).toMatch(/- arch: arm64\n\s+runner: ubuntu-\S+-arm\n/);
    // 片方だけのイメージに :latest が付かないよう、ビルドの側ではタグを付けない
    expect(build).toContain('push-by-digest=true');
    expect(build).not.toContain('outputs.tags');
    expect(merge).toContain('needs: build');
    expect(merge).toContain('image: [texture-archive, texture-archive-tusd]');
  });

  it('ブランチへの push では作らない（開発中のものが公開のイメージにならないように）', () => {
    const triggers = workflow.split(/^on:\n/m)[1].split(/^\S/m)[0];
    expect(triggers).not.toContain('branches');
    expect(triggers).toContain("tags: ['v*']");
  });
});
