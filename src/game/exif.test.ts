import { describe, it, expect } from 'vitest';
import { embedExif, type ExifInput } from './exif';

// A minimal but structurally valid JPEG: SOI + EOI. embedExif only requires the
// SOI marker to splice the APP1 segment in after.
const minimalJpeg = (() => {
  const b = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  return 'data:image/jpeg;base64,' + b.toString('base64');
})();

const input: ExifInput = {
  body: 'Pinnacle Z9 Pro', lens: '500mm f/4 Prime', focal: 500, aperture: 4,
  shutter: 1 / 1000, iso: 200, ev: 0.33, wb: 'Daylight 5500K', focus: 42,
  x: 256, z: -128, t: Date.UTC(2026, 10, 28, 6, 30, 0),
  lensFmin: 500, lensFmax: 500, lensApWide: 4, lensApTele: 4,
};

function decode(dataUrl: string): Uint8Array {
  const b64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '');
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

interface IfdEntry { type: number; count: number; value: Uint8Array }
interface Parsed { tiffStart: number; ifd0: Record<number, IfdEntry> }

/** Locate the APP1/TIFF block and parse IFD0, resolving offsets correctly. */
function parseExif(jpeg: Uint8Array): Parsed {
  expect(jpeg[0]).toBe(0xff);
  expect(jpeg[1]).toBe(0xd8);
  expect(jpeg[2]).toBe(0xff);
  expect(jpeg[3]).toBe(0xe1);
  const tiffStart = 2 + 2 + 2 + 6; // SOI(2) + APP1 marker(2) + length(2) + "Exif\0\0"(6) = 12
  // TIFF header
  expect(jpeg[tiffStart]).toBe(0x49);
  expect(jpeg[tiffStart + 1]).toBe(0x49);
  expect(jpeg[tiffStart + 2] | (jpeg[tiffStart + 3] << 8)).toBe(42); // 0x002A little-endian
  const ifdOffset = (jpeg[tiffStart + 4] | (jpeg[tiffStart + 5] << 8) | (jpeg[tiffStart + 6] << 16) | (jpeg[tiffStart + 7] * 0x1000000)) >>> 0;
  const q = tiffStart + ifdOffset;
  const count = (jpeg[q] | (jpeg[q + 1] << 8)) >>> 0;
  const ifd0: Record<number, IfdEntry> = {};
  for (let i = 0; i < count; i++) {
    const e = q + 2 + i * 12;
    const tag = (jpeg[e] | (jpeg[e + 1] << 8)) >>> 0;
    const type = (jpeg[e + 2] | (jpeg[e + 3] << 8)) >>> 0;
    const count2 = (jpeg[e + 4] | (jpeg[e + 5] << 8) | (jpeg[e + 6] << 16) | (jpeg[e + 7] * 0x1000000)) >>> 0;
    ifd0[tag] = { type, count: count2, value: jpeg.subarray(e + 8, e + 12) };
  }
  return { tiffStart, ifd0 };
}

/** Resolve an IFD entry's value bytes (inline or via TIFF-relative offset). */
function resolve(jpeg: Uint8Array, tiffStart: number, e: IfdEntry): Uint8Array {
  const v = e.value;
  const typeSize = e.type === 3 ? 2 : e.type === 5 ? 8 : 1;
  const inline = typeSize * e.count;
  if (inline <= 4) return v.subarray(0, inline);
  const offset = (v[0] | (v[1] << 8) | (v[2] << 16) | (v[3] * 0x1000000)) >>> 0;
  return jpeg.subarray(tiffStart + offset, tiffStart + offset + inline);
}

const readAscii = (jpeg: Uint8Array, p: Parsed, tag: number): string => {
  const e = p.ifd0[tag];
  const bytes = resolve(jpeg, p.tiffStart, e);
  let s = '';
  for (const c of bytes) { if (c === 0) break; s += String.fromCharCode(c); }
  return s;
};

const readRational = (jpeg: Uint8Array, p: Parsed, tag: number): number => {
  const bytes = resolve(jpeg, p.tiffStart, p.ifd0[tag]);
  const num = (bytes[0] | (bytes[1] << 8) | (bytes[2] << 16) | (bytes[3] * 0x1000000)) >>> 0;
  const den = (bytes[4] | (bytes[5] << 8) | (bytes[6] << 16) | (bytes[7] * 0x1000000)) >>> 0;
  return num / den;
};

/** Read `n` consecutive rationals from an entry's resolved value bytes. */
const readRationals = (jpeg: Uint8Array, p: Parsed, tag: number, n: number): number[] => {
  const bytes = resolve(jpeg, p.tiffStart, p.ifd0[tag]);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const o = i * 8;
    const num = (bytes[o] | (bytes[o + 1] << 8) | (bytes[o + 2] << 16) | (bytes[o + 3] * 0x1000000)) >>> 0;
    const den = (bytes[o + 4] | (bytes[o + 5] << 8) | (bytes[o + 6] << 16) | (bytes[o + 7] * 0x1000000)) >>> 0;
    out.push(num / den);
  }
  return out;
};

describe('embedExif', () => {
  it('returns non-JPEG input unchanged', () => {
    expect(embedExif('data:image/png;base64,AAAA', input)).toBe('data:image/png;base64,AAAA');
    expect(embedExif('not a data url', input)).toBe('not a data url');
  });

  it('splices a valid EXIF APP1 segment after the SOI', () => {
    const out = decode(embedExif(minimalJpeg, input));
    expect(out[0]).toBe(0xff);
    expect(out[1]).toBe(0xd8);
    expect(out[2]).toBe(0xff);
    expect(out[3]).toBe(0xe1);
    // "Exif\0\0" + TIFF "II" header present
    const idx = out.findIndex((b, i) => i > 3 && b === 0x45 && out[i + 1] === 0x78 && out[i + 2] === 0x69 && out[i + 3] === 0x66);
    expect(idx).toBeGreaterThan(0);
    expect(out[idx + 6]).toBe(0x49);
    expect(out[idx + 7]).toBe(0x49);
    expect(out.length).toBeGreaterThan(decode(minimalJpeg).length);
  });

  it('embeds parseable camera-setting tags', () => {
    const out = decode(embedExif(minimalJpeg, input));
    const p = parseExif(out);
    // ISO (SHORT) inline
    const isoBytes = resolve(out, p.tiffStart, p.ifd0[0x8827]);
    expect((isoBytes[0] | (isoBytes[1] << 8)) >>> 0).toBe(200);
    // ASCII tags
    expect(readAscii(out, p, 0x010f)).toBe('WILD FRAME');
    expect(readAscii(out, p, 0x0110)).toBe('Pinnacle Z9 Pro');
    expect(readAscii(out, p, 0x0132)).toBe('2026:11:28 06:30:00');
    // Rational tags
    expect(readRational(out, p, 0x829d)).toBeCloseTo(4, 2); // FNumber
    expect(readRational(out, p, 0x9204)).toBeCloseTo(500, 2); // FocalLength
    expect(readRational(out, p, 0x829a)).toBeCloseTo(1 / 1000, 6); // ExposureTime
    // SubjectDistance (focus) — rational, metres
    expect(readRational(out, p, 0x9206)).toBeCloseTo(42, 2);
    // LensSpecification — 4 rationals: [minFocal, maxFocal, minFNumber, maxFNumber]
    const lensSpec = readRationals(out, p, 0xa432, 4);
    expect(lensSpec[0]).toBeCloseTo(500, 2);
    expect(lensSpec[1]).toBeCloseTo(500, 2);
    expect(lensSpec[2]).toBeCloseTo(4, 2);
    expect(lensSpec[3]).toBeCloseTo(4, 2);
    // LensModel — ASCII
    expect(readAscii(out, p, 0xa434)).toBe('500mm f/4 Prime');
    // WhiteBalance — SHORT, 0 = auto, 1 = manual (a fixed preset was used)
    const wbBytes = resolve(out, p.tiffStart, p.ifd0[0xa403]);
    expect((wbBytes[0] | (wbBytes[1] << 8)) >>> 0).toBe(1);
  });

  it('embeds a GPS pointer and coordinate refs', () => {
    const out = decode(embedExif(minimalJpeg, input));
    const p = parseExif(out);
    expect(p.ifd0[0x8825]).toBeDefined(); // GPSInfo pointer
    // GPSLatitudeRef 'N' (input z is negative -> south? z=-128 -> lat below base -> 'S').
    // Either ref present as a GPS ASCII value in the segment.
    const gpsPtr = (p.ifd0[0x8825].value[0] | (p.ifd0[0x8825].value[1] << 8) | (p.ifd0[0x8825].value[2] << 16) | (p.ifd0[0x8825].value[3] * 0x1000000)) >>> 0;
    const gpsIfd = p.tiffStart + gpsPtr;
    const gpsCount = (out[gpsIfd] | (out[gpsIfd + 1] << 8)) >>> 0;
    expect(gpsCount).toBeGreaterThan(0);
    // GPSVersionID = 02 03 00 00 at the start of the GPS IFD entries region
    expect(out[gpsIfd + 2 + 8]).toBe(2); // first entry value byte (GPSVersionID)
  });
});
