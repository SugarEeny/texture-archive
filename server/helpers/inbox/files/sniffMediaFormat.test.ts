// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { ALLOWED_EXTENSIONS } from '../../finalizeValidation';
import {
  id3TagEnd,
  sniffAudioFormat,
  sniffVideoFormat,
  sniffLayeredImageFormat,
  AFTER_ID3_BYTES,
  HEAD_BYTES
} from './sniffMediaFormat';

const ascii = (s: string) => Buffer.from(s, 'latin1');
const pad = (b: Buffer, n = 32) => Buffer.concat([b, Buffer.alloc(Math.max(0, n - b.length))]);

function syncsafe(n: number): Buffer {
  return Buffer.from([(n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f]);
}
function id3(tagSize: number, flags = 0): Buffer {
  return Buffer.concat([ascii('ID3'), Buffer.from([4, 0, flags]), syncsafe(tagSize)]);
}
function ftyp(brand: string): Buffer {
  return pad(Buffer.concat([Buffer.from([0, 0, 0, 0x18]), ascii('ftyp'), ascii(brand)]));
}
function ebml(docType: string): Buffer {
  const dt = Buffer.concat([Buffer.from([0x42, 0x82, 0x80 | docType.length]), ascii(docType)]);
  const ver = Buffer.from([0x42, 0x86, 0x81, 0x01]);
  const body = Buffer.concat([ver, dt]);
  return pad(Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x80 | body.length]), body]));
}
const mpegFrame = pad(Buffer.from([0xff, 0xfb, 0x90, 0x00]));

describe('sniffAudioFormat', () => {
  it('MPEG フレーム同期を mp3 とみなす', () => {
    expect(sniffAudioFormat(mpegFrame)).toBe('mp3');
  });
  it('ただの 0xFF の並びや layer 00 は mp3 としない', () => {
    expect(sniffAudioFormat(Buffer.alloc(32, 0xff))).toBeNull();
    expect(sniffAudioFormat(pad(Buffer.from([0xff, 0xf1, 0x50, 0x80])))).toBeNull(); // ADTS（layer 00）
    expect(sniffAudioFormat(pad(Buffer.from([0xff, 0xe0, 0x00, 0x00])))).toBeNull();
  });
  it('ID3 の後が MPEG なら mp3', () => {
    const buf = Buffer.concat([id3(20), Buffer.alloc(20), mpegFrame]);
    expect(sniffAudioFormat(buf)).toBe('mp3');
  });
  it('ID3 の後が fLaC なら flac', () => {
    const buf = Buffer.concat([id3(20), Buffer.alloc(20), pad(ascii('fLaC'))]);
    expect(sniffAudioFormat(buf)).toBe('flac');
  });
  it('ID3 タグが head に収まらない時は afterId3 で判定する', () => {
    const head = pad(id3(1_000_000), HEAD_BYTES);
    expect(id3TagEnd(head)).toBe(1_000_010);
    expect(sniffAudioFormat(head, ascii('fLaC'))).toBe('flac');
    expect(sniffAudioFormat(head, Buffer.from([0xff, 0xfb, 0x90, 0]))).toBe('mp3');
    expect(AFTER_ID3_BYTES).toBe(4);
  });
  it('ID3 のフッタ有りフラグは 10 バイト足す', () => {
    expect(id3TagEnd(pad(id3(100, 0x10)))).toBe(120);
  });
  it('syncsafe でない長さの ID3 は読み飛ばさず mp3 扱いにも寄せない（end は null）', () => {
    const bad = pad(Buffer.concat([ascii('ID3'), Buffer.from([4, 0, 0, 0x80, 0, 0, 0])]));
    expect(id3TagEnd(bad)).toBeNull();
  });
  it.each(['RIFF', 'RF64', 'BW64'])('%s....WAVE を wav とする', (tag) => {
    const buf = pad(Buffer.concat([ascii(tag), Buffer.alloc(4), ascii('WAVE')]));
    expect(sniffAudioFormat(buf)).toBe('wav');
  });
  it('RIFF でも WAVE でなければ判定しない', () => {
    expect(
      sniffAudioFormat(pad(Buffer.concat([ascii('RIFF'), Buffer.alloc(4), ascii('AVI ')])))
    ).toBeNull();
  });
  it('fLaC / ftyp / OggS', () => {
    expect(sniffAudioFormat(pad(ascii('fLaC')))).toBe('flac');
    expect(sniffAudioFormat(ftyp('M4A '))).toBe('m4a');
    expect(sniffAudioFormat(pad(ascii('OggS')))).toBe('ogg');
  });
  it('判定不能・空・短すぎる入力は null', () => {
    expect(sniffAudioFormat(pad(ascii('hello world, not audio')))).toBeNull();
    expect(sniffAudioFormat(Buffer.alloc(0))).toBeNull();
    expect(sniffAudioFormat(Buffer.from([0xff]))).toBeNull();
    expect(sniffAudioFormat(ascii('ID3'))).toBeNull();
    expect(sniffAudioFormat(ascii('RIFF'))).toBeNull();
  });
});

describe('sniffVideoFormat', () => {
  it('ftyp のメジャーブランドで mov / m4v / mp4 を分ける', () => {
    expect(sniffVideoFormat(ftyp('qt  '))).toBe('mov');
    expect(sniffVideoFormat(ftyp('M4V '))).toBe('m4v');
    expect(sniffVideoFormat(ftyp('isom'))).toBe('mp4');
    expect(sniffVideoFormat(ftyp('mp42'))).toBe('mp4');
  });
  it('EBML の DocType で webm / mkv を分ける', () => {
    expect(sniffVideoFormat(ebml('webm'))).toBe('webm');
    expect(sniffVideoFormat(ebml('matroska'))).toBe('mkv');
  });
  it('未知の DocType・DocType が無い EBML は null', () => {
    expect(sniffVideoFormat(ebml('other'))).toBeNull();
    expect(
      sniffVideoFormat(pad(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x84, 0x42, 0x86, 0x81, 0x01])))
    ).toBeNull();
  });
  it('判定不能・空・短すぎる入力は null', () => {
    expect(sniffVideoFormat(pad(ascii('not a video')))).toBeNull();
    expect(sniffVideoFormat(Buffer.alloc(0))).toBeNull();
    expect(sniffVideoFormat(Buffer.from([0x1a, 0x45]))).toBeNull();
    expect(sniffVideoFormat(ascii('ftyp'))).toBeNull();
    expect(sniffVideoFormat(ebml('webm').subarray(0, 12))).toBeNull();
  });
});

describe('finalize の許可表との整合', () => {
  const audioResults = [
    sniffAudioFormat(mpegFrame),
    sniffAudioFormat(pad(Buffer.concat([ascii('RIFF'), Buffer.alloc(4), ascii('WAVE')]))),
    sniffAudioFormat(pad(ascii('fLaC'))),
    sniffAudioFormat(ftyp('M4A ')),
    sniffAudioFormat(pad(ascii('OggS')))
  ];
  const videoResults = [
    sniffVideoFormat(ftyp('qt  ')),
    sniffVideoFormat(ftyp('M4V ')),
    sniffVideoFormat(ftyp('isom')),
    sniffVideoFormat(ebml('webm')),
    sniffVideoFormat(ebml('matroska'))
  ];
  it('音声の判定結果は voice / audio の許可拡張子の部分集合', () => {
    for (const ext of audioResults) {
      expect(ext).not.toBeNull();
      expect(ALLOWED_EXTENSIONS.voice.has(ext as string)).toBe(true);
      expect(ALLOWED_EXTENSIONS.audio.has(ext as string)).toBe(true);
    }
  });
  it('動画の判定結果は video の許可拡張子の部分集合', () => {
    for (const ext of videoResults) {
      expect(ext).not.toBeNull();
      expect(ALLOWED_EXTENSIONS.video.has(ext as string)).toBe(true);
    }
  });
});

describe('sniffLayeredImageFormat', () => {
  const psd = (version: number) => {
    const b = pad(ascii('8BPS'));
    b.writeUInt16BE(version, 4);
    return b;
  };
  it('8BPS + 版 1 は psd', () => {
    expect(sniffLayeredImageFormat(psd(1))).toBe('psd');
  });
  it('PSB（版 2）や不明な版は null', () => {
    expect(sniffLayeredImageFormat(psd(2))).toBeNull();
    expect(sniffLayeredImageFormat(psd(0))).toBeNull();
  });
  it('先頭 8 バイトが CSFCHUNK なら clip', () => {
    expect(sniffLayeredImageFormat(pad(ascii('CSFCHUNK')))).toBe('clip');
  });
  it('短すぎる・無関係なバイト列は null', () => {
    expect(sniffLayeredImageFormat(ascii('8BPS'))).toBeNull();
    expect(sniffLayeredImageFormat(ascii('CSFCHUN'))).toBeNull();
    expect(sniffLayeredImageFormat(pad(ascii('hello')))).toBeNull();
  });
});
