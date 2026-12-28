/**
 * npm 以外で同梱しているもの・別のプログラムとして使うもの。自動では集められないので手で書く。
 * `THIRD_PARTY_NOTICES.md` の表と同じ内容にする（ずれは licenseAssets.test.ts が落とす）。
 */
export interface BundledSoftware {
  name: string;
  version: string | null;
  license: string;
  url: string;
  /** 全文のファイル（リポジトリの根からのパス）。Docker のビルドは *.md を持たないので *.md は指さない */
  textFile: string | null;
}

const alpine = (
  name: string,
  license: string,
  { pkg = name, textFile = null }: { pkg?: string; textFile?: string | null } = {}
): BundledSoftware => ({
  name,
  version: null,
  license,
  url: `https://pkgs.alpinelinux.org/packages?name=${pkg}`,
  textFile
});

export const BUNDLED_SOFTWARE: readonly BundledSoftware[] = [
  {
    name: 'tusd',
    version: 'v2.10.4（改変あり）',
    license: 'MIT',
    url: 'https://github.com/tus/tusd',
    textFile: 'third_party/tusd-mdc/LICENSE.txt'
  },
  {
    name: 'Manrope',
    version: null,
    license: 'SIL OFL 1.1',
    url: 'https://github.com/sharanda/manrope',
    textFile: 'public/fonts/OFL.txt'
  },
  {
    name: 'shadcn/ui',
    version: null,
    license: 'MIT',
    url: 'https://github.com/shadcn-ui/ui',
    textFile: 'scripts/licenses/texts/shadcn-ui.txt'
  },
  {
    name: 'Node.js',
    version: null,
    license: 'MIT',
    url: 'https://github.com/nodejs/node',
    textFile: 'scripts/licenses/texts/nodejs.txt'
  },
  // Alpine の ffmpeg は --enable-gpl --enable-version3 で作られていて、全体は GPL-3.0 以降になる
  alpine('ffmpeg', 'GPL-3.0-or-later', { textFile: 'scripts/licenses/texts/GPL-3.0.txt' }),
  alpine('poppler-utils', 'GPL-2.0-or-later', { textFile: 'scripts/licenses/texts/GPL-2.0.txt' }),
  alpine('chromaprint', 'MIT'),
  alpine('Mesa', 'MIT AND SGI-B-2.0 AND BSL-1.0', { pkg: 'mesa-va-gallium' }),
  alpine('intel-media-driver', 'BSD-3-Clause AND MIT'),
  alpine('libva-intel-driver', 'MIT')
];
