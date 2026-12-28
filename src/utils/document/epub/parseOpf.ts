// epub の OPF（package document）解析。純関数・DOMParser 使用（jsdom で動作）。

export interface OpfResult {
  /** spine 順の xhtml 絶対パス（zip 内） */
  spinePaths: string[];
  /** 画像の zip 内絶対パス → media-type */
  imagePaths: Map<string, string>;
}

function parseXml(xml: string): Document {
  return new DOMParser().parseFromString(xml, 'application/xml');
}

/** META-INF/container.xml から OPF ファイルのパスを取り出す */
export function opfPathFromContainer(containerXml: string): string | null {
  const doc = parseXml(containerXml);
  const rootfile = doc.getElementsByTagName('rootfile')[0];
  return rootfile?.getAttribute('full-path') ?? null;
}

/** OPF ディレクトリを基準に相対 href を zip 内絶対パスへ解決する */
export function resolveHref(opfPath: string, href: string): string {
  const baseDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';
  const segments = (baseDir ? `${baseDir}/${href}` : href).split('/');
  const stack: string[] = [];
  for (const seg of segments) {
    if (seg === '..') stack.pop();
    else if (seg !== '.' && seg !== '') stack.push(seg);
  }
  return stack.join('/');
}

export function parseOpf(opfPath: string, opfXml: string): OpfResult {
  const doc = parseXml(opfXml);
  const items = new Map<string, { href: string; type: string }>();
  for (const item of Array.from(doc.getElementsByTagName('item'))) {
    const id = item.getAttribute('id');
    const href = item.getAttribute('href');
    if (id && href) {
      items.set(id, { href, type: item.getAttribute('media-type') ?? '' });
    }
  }

  const spinePaths: string[] = [];
  for (const ref of Array.from(doc.getElementsByTagName('itemref'))) {
    const idref = ref.getAttribute('idref');
    const item = idref ? items.get(idref) : undefined;
    if (item) spinePaths.push(resolveHref(opfPath, item.href));
  }

  const imagePaths = new Map<string, string>();
  for (const { href, type } of items.values()) {
    if (type.startsWith('image/')) imagePaths.set(resolveHref(opfPath, href), type);
  }

  return { spinePaths, imagePaths };
}
