import { describe, expect, it } from 'vitest';
import { mergeAudioTracks } from './mergeAudioTracks';
import type { RawAudioTag } from './types';

describe('mergeAudioTracks', () => {
  it('全トラックで一致した値を作品単位のメタデータにする', () => {
    const tracks: RawAudioTag[] = [
      { album: '魔女の旅', albumartist: '山田太郎', genre: ['ファンタジー'], year: 2020 },
      { album: '魔女の旅', albumartist: '山田太郎', genre: ['ファンタジー'], year: 2020 }
    ];

    const result = mergeAudioTracks(tracks);

    expect(result).toEqual({
      source: 'audio',
      title: '魔女の旅',
      primaryCreator: '山田太郎',
      creators: [],
      tagNames: ['ファンタジー'],
      releaseDate: '2020-01-01'
    });
  });

  // トラックごとに割れている値は「作品の」情報ではないので採用しない
  it('一致しない項目は候補から外す', () => {
    const tracks: RawAudioTag[] = [
      { album: '魔女の旅', year: 2020 },
      { album: '魔女の旅', year: 2021 }
    ];

    const result = mergeAudioTracks(tracks);

    expect(result?.title).toBe('魔女の旅');
    expect(result?.releaseDate).toBeUndefined();
  });

  it('albumartist が無ければ全曲共通の artist を代表者にする', () => {
    const tracks: RawAudioTag[] = [
      { album: 'A', artist: '山田太郎' },
      { album: 'A', artist: '山田太郎' }
    ];

    const result = mergeAudioTracks(tracks);

    expect(result?.primaryCreator).toBe('山田太郎');
    expect(result?.creators).toEqual([]);
  });

  // 同人音楽の典型構成（albumartist = サークル / artist = 曲ごとの歌い手）
  it('代表者が居てもトラックごとに割れた artist はクレジットに載せる', () => {
    const tracks: RawAudioTag[] = [
      { album: 'A', albumartist: 'サークルA', artist: '山田太郎' },
      { album: 'A', albumartist: 'サークルA', artist: '佐藤次郎' }
    ];

    const result = mergeAudioTracks(tracks);

    expect(result?.primaryCreator).toBe('サークルA');
    expect(result?.creators).toEqual([
      { name: '山田太郎', sourceRole: 'artist' },
      { name: '佐藤次郎', sourceRole: 'artist' }
    ]);
  });

  it('artist が割れていて代表者が居ないときは全員クレジットに載せる', () => {
    const tracks: RawAudioTag[] = [
      { album: 'A', artist: '山田太郎' },
      { album: 'A', artist: '佐藤次郎' }
    ];

    const result = mergeAudioTracks(tracks);

    expect(result?.primaryCreator).toBeUndefined();
    expect(result?.creators).toEqual([
      { name: '山田太郎', sourceRole: 'artist' },
      { name: '佐藤次郎', sourceRole: 'artist' }
    ]);
  });

  it('albumartist 自体が割れているときもクレジットに載せる', () => {
    const tracks: RawAudioTag[] = [
      { album: 'A', albumartist: '山田太郎' },
      { album: 'A', albumartist: '佐藤次郎' }
    ];

    const result = mergeAudioTracks(tracks);

    expect(result?.primaryCreator).toBeUndefined();
    expect(result?.creators).toEqual([
      { name: '山田太郎', sourceRole: 'albumartist' },
      { name: '佐藤次郎', sourceRole: 'albumartist' }
    ]);
  });

  it('composer は割れていても全員クレジットに載せ、アーティストの後ろに並べる', () => {
    const tracks: RawAudioTag[] = [
      { album: 'A', albumartist: 'サークルA', artist: '山田太郎', composer: '鈴木花子' },
      { album: 'A', albumartist: 'サークルA', artist: '山田太郎', composer: '高橋三郎' }
    ];

    expect(mergeAudioTracks(tracks)?.creators).toEqual([
      { name: '山田太郎', sourceRole: 'artist' },
      { name: '鈴木花子', sourceRole: 'composer' },
      { name: '高橋三郎', sourceRole: 'composer' }
    ]);
  });

  it('役割と名前が同じものは1件にまとめる', () => {
    const tracks: RawAudioTag[] = [
      { album: 'A', albumartist: '山田太郎', artist: '佐藤次郎' },
      { album: 'A', albumartist: '佐藤次郎', artist: '山田太郎' }
    ];

    // albumartist / artist は同じロールへ写るので、名前ごとに1行だけになる
    expect(mergeAudioTracks(tracks)?.creators).toEqual([
      { name: '山田太郎', sourceRole: 'albumartist' },
      { name: '佐藤次郎', sourceRole: 'artist' }
    ]);
  });

  // 役割は後段で作品形式から決まる。ここで畳んでしまうと voice を選んだとき
  // 「演者」と「作曲者」に分けられなくなる
  it('同じ人物でもアーティストと作曲者は別の行として残す', () => {
    const tracks: RawAudioTag[] = [
      { album: 'A', albumartist: 'サークルA', artist: '山田太郎', composer: '山田太郎' },
      { album: 'A', albumartist: 'サークルA', artist: '佐藤次郎', composer: '山田太郎' }
    ];

    expect(mergeAudioTracks(tracks)?.creators).toEqual([
      { name: '山田太郎', sourceRole: 'artist' },
      { name: '佐藤次郎', sourceRole: 'artist' },
      { name: '山田太郎', sourceRole: 'composer' }
    ]);
  });

  it('トラックが無い / 何も取り出せない場合は null', () => {
    expect(mergeAudioTracks([])).toBeNull();
    expect(mergeAudioTracks([{}, {}])).toBeNull();
  });

  it('アーティストしか取れなくても結果を返す', () => {
    expect(mergeAudioTracks([{ albumartist: 'サークルA' }])).toMatchObject({
      primaryCreator: 'サークルA'
    });
  });
});
