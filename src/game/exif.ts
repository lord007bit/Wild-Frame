/**
 * EXIF embedding for captured photographs.
 *
 * `grabImage()` produces a bare JPEG snapshot of the canvas with no metadata.
 * `embedExif` re-encodes that JPEG with a real EXIF APP1 segment carrying the
 * camera settings (body, lens + lens spec, focal length, aperture, shutter,
 * ISO, exposure bias, white balance, focus distance) and the in-game GPS
 * position, so a downloaded photo carries authentic-looking metadata rather
 * than just the on-screen caption.
 *
 * The implementation builds a little-endian TIFF/EXIF block by hand (no
 * dependency) and splices the APP1 segment in immediately after the JPEG SOI
 * marker, which is the standard placement.
 */

export interface ExifInput {
  body: string;
  lens: string;
  focal: number;       // mm
  aperture: number;    // f-number
  shutter: number;     // seconds
  iso: number;
  ev: number;          // exposure compensation
  wb: string;          // white balance label
  focus: number;       // focus distance, metres
  x: number;           // world position
  z: number;
  t: number;           // capture timestamp (ms)
  // Lens spec (min/max focal length and f-number). Optional: when absent the
  // current focal length / aperture are used, which is exact for prime lenses.
  lensFmin?: number;
  lensFmax?: number;
  lensApWide?: number;
  lensApTele?: number;
}

// A fictional reserve origin; in-game world coordinates are mapped onto a small
// lat/lon span around it so the embedded GPS reflects the in-game location.
const BASE_LAT = 1.0;
const BASE_LON = 36.0;
const WORLD_SPAN = 0.02; // degrees ~ 2.2 km at the equator

// ---- low-level writers ---------------------------------------------------
const u16 = (n: number) => new Uint8Array([n & 0xff, (n >> 8) & 0xff]);
const u32 = (n: number) => new Uint8Array([n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff]);
const ascii = (s: string) => Uint8Array.from(s + '\0', (c) => c.charCodeAt(0));
const rational = (num: number, den: number) => {
  const a = u32(num), b = u32(den);
  return new Uint8Array([a[0], a[1], a[2], a[3], b[0], b[1], b[2], b[3]]);
};

type IfdEntry = { tag: number; type: number; count: number; value: Uint8Array };

// EXIF value types
const BYTE = 1, ASCII = 2, SHORT = 3, LONG = 4, RATIONAL = 5;

function concat(parts: Uint8Array[]): Uint8Array {
  const len = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(len);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

/** Build the TIFF/EXIF block (everything after the "Exif\0\0" identifier). */
function buildTiff(input: ExifInput): Uint8Array {
  const d = new Date(input.t);
  const dateStr =
    `${d.getFullYear()}:${String(d.getMonth() + 1).padStart(2, '0')}:${String(d.getDate()).padStart(2, '0')} ` +
    `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;

  // IFD0 entries. Rational/ASCII values larger than 4 bytes are stored by offset.
  const exposureTime = input.shutter <= 1 ? rational(1, Math.max(1, Math.round(1 / input.shutter))) : rational(Math.round(input.shutter), 1);
  const fnumber = rational(Math.round(input.aperture * 100), 100);
  const focal = rational(Math.round(input.focal * 100), 100);
  const evBias = rational(Math.round(input.ev * 1000), 1000);
  // Lens specification: [minFocal, maxFocal, minFNumber, maxFNumber]. Falls
  // back to the current focal length / aperture for primes (fmin == fmax).
  const lensFmin = input.lensFmin ?? input.focal;
  const lensFmax = input.lensFmax ?? input.focal;
  const lensApWide = input.lensApWide ?? input.aperture;
  const lensApTele = input.lensApTele ?? input.aperture;
  const lensSpec = concat([
    rational(Math.round(lensFmin * 100), 100),
    rational(Math.round(lensFmax * 100), 100),
    rational(Math.round(lensApWide * 100), 100),
    rational(Math.round(lensApTele * 100), 100),
  ]);
  // White balance: 0 = auto, 1 = manual (any fixed preset).
  const wbAuto = input.wb === 'AWB' ? 0 : 1;
  // Subject (focus) distance in metres.
  const subjectDist = rational(Math.round(Math.max(0, input.focus) * 100), 100);

  const ifd0: IfdEntry[] = [
    { tag: 0x010f, type: ASCII, count: ascii('WILD FRAME').length, value: ascii('WILD FRAME') }, // Make
    { tag: 0x0110, type: ASCII, count: ascii(input.body).length, value: ascii(input.body) },     // Model
    { tag: 0x0132, type: ASCII, count: ascii(dateStr).length, value: ascii(dateStr) },          // DateTime
    { tag: 0x829a, type: RATIONAL, count: 1, value: exposureTime },                              // ExposureTime
    { tag: 0x829d, type: RATIONAL, count: 1, value: fnumber },                                   // FNumber
    { tag: 0x8827, type: SHORT, count: 1, value: u16(input.iso) },                               // ISOSpeedRatings
    { tag: 0x9204, type: RATIONAL, count: 1, value: focal },                                     // FocalLength
    { tag: 0x9207, type: RATIONAL, count: 1, value: evBias },                                    // ExposureBiasValue
    { tag: 0x928a, type: SHORT, count: 1, value: u16(Math.round(input.focal)) },                 // FocalLengthIn35mmFilm
    { tag: 0x9206, type: RATIONAL, count: 1, value: subjectDist },                               // SubjectDistance (focus)
    { tag: 0xa403, type: SHORT, count: 1, value: u16(wbAuto) },                                  // WhiteBalance
    { tag: 0xa432, type: RATIONAL, count: 4, value: lensSpec },                                  // LensSpecification
    { tag: 0xa434, type: ASCII, count: ascii(input.lens).length, value: ascii(input.lens) },     // LensModel
    { tag: 0x8825, type: LONG, count: 1, value: u32(0) },                                        // GPSInfo (offset filled during serialization)
  ];

  // GPS coordinates from world position.
  const lat = BASE_LAT + (input.z / 1024) * WORLD_SPAN;
  const lon = BASE_LON + (input.x / 1024) * WORLD_SPAN;
  const toDMS = (v: number, positive: string, negative: string) => {
    const ref = v >= 0 ? positive : negative;
    const av = Math.abs(v);
    const deg = Math.floor(av);
    const minFloat = (av - deg) * 60;
    const min = Math.floor(minFloat);
    const sec = (minFloat - min) * 60;
    return { ref, rationals: [rational(deg, 1), rational(min, 1), rational(Math.round(sec * 10000), 10000)] };
  };
  const latDMS = toDMS(lat, 'N', 'S');
  const lonDMS = toDMS(lon, 'E', 'W');

  const gps: IfdEntry[] = [
    { tag: 0x0000, type: BYTE, count: 4, value: Uint8Array.from([2, 3, 0, 0]) },               // GPSVersionID
    { tag: 0x0001, type: ASCII, count: ascii(latDMS.ref).length, value: ascii(latDMS.ref) },   // GPSLatitudeRef
    { tag: 0x0002, type: RATIONAL, count: 3, value: concat(latDMS.rationals) },                 // GPSLatitude
    { tag: 0x0003, type: ASCII, count: ascii(lonDMS.ref).length, value: ascii(lonDMS.ref) },   // GPSLongitudeRef
    { tag: 0x0004, type: RATIONAL, count: 3, value: concat(lonDMS.rationals) },                 // GPSLongitude
    { tag: 0x0005, type: BYTE, count: 1, value: Uint8Array.from([0]) },                         // GPSAltitudeRef
  ];

  // Layout: TIFF header (8) + IFD0 + GPS IFD + overflow data.
  const ifd0Size = 2 + ifd0.length * 12 + 4;
  const gpsOffset = 8 + ifd0Size;
  const gpsSize = 2 + gps.length * 12 + 4;

  // Serialize IFD0, resolving GPS pointer and overflow offsets.
  const ifd0Bytes: Uint8Array[] = [u16(ifd0.length)];
  const overflow: Uint8Array[] = [];
  let overflowPos = gpsOffset + gpsSize;
  for (const e of ifd0) {
    let val = e.value;
    if (e.tag === 0x8825) {
      val = u32(gpsOffset); // GPSInfo pointer
    } else if (val.length > 4) {
      val = u32(overflowPos);
      overflow.push(e.value);
      overflowPos += e.value.length;
    } else if (val.length === 4) {
      // fits inline, keep as-is
    } else {
      // pad short/byte values to 4 bytes, left-aligned (TIFF standard: data
      // occupies the leading bytes, remaining bytes are zero-filled).
      const pad = new Uint8Array(4);
      pad.set(val);
      val = pad;
    }
    ifd0Bytes.push(u16(e.tag), u16(e.type), u32(e.count), val);
  }
  ifd0Bytes.push(u32(0)); // no next IFD

  // Serialize GPS IFD (no overflow needed: all values fit inline or are pointers).
  const gpsBytes: Uint8Array[] = [u16(gps.length)];
  for (const e of gps) {
    let val = e.value;
    if (val.length > 4) {
      val = u32(overflowPos);
      overflow.push(e.value);
      overflowPos += e.value.length;
    } else if (val.length < 4) {
      const pad = new Uint8Array(4);
      pad.set(val); // left-aligned, zero-filled (TIFF standard)
      val = pad;
    }
    gpsBytes.push(u16(e.tag), u16(e.type), u32(e.count), val);
  }
  gpsBytes.push(u32(0));

  return concat([
    Uint8Array.from([0x49, 0x49]), // "II" little-endian
    u16(42),
    u32(8), // IFD0 offset
    ...ifd0Bytes,
    ...gpsBytes,
    ...overflow,
  ]);
}

/** Build the full EXIF APP1 segment (marker + length + "Exif\0\0" + TIFF). */
function buildApp1(input: ExifInput): Uint8Array {
  const tiff = buildTiff(input);
  const identifier = Uint8Array.from([0x45, 0x78, 0x69, 0x66, 0x00, 0x00]); // "Exif\0\0"
  const payload = concat([identifier, tiff]);
  const len = payload.length + 2; // length field includes itself
  return concat([Uint8Array.from([0xff, 0xe1]), u16(len), payload]);
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    s += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)) as unknown as number[]);
  }
  return btoa(s);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Embed EXIF metadata into a JPEG data URL. Returns a new data URL; the input
 * is left untouched. If the data is not a JPEG, the original is returned.
 */
export function embedExif(jpegDataUrl: string, input: ExifInput): string {
  const m = /^data:image\/jpeg;base64,(.+)$/.exec(jpegDataUrl);
  if (!m) return jpegDataUrl;
  const jpeg = fromBase64(m[1]);
  // Must be a JPEG (SOI = FF D8) and not already carrying an EXIF APP1.
  if (jpeg.length < 4 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return jpegDataUrl;
  let hasApp1 = false;
  for (let i = 2; i < jpeg.length - 3; i++) {
    if (jpeg[i] === 0xff && (jpeg[i + 1] === 0xe1)) {
      // already carries an APP1 (EXIF or otherwise); skip to avoid double-embedding
      hasApp1 = true;
      break;
    }
  }
  if (hasApp1) return jpegDataUrl;
  const app1 = buildApp1(input);
  const out = new Uint8Array(2 + app1.length + (jpeg.length - 2));
  out.set(jpeg.subarray(0, 2), 0); // SOI
  out.set(app1, 2);
  out.set(jpeg.subarray(2), 2 + app1.length);
  return 'data:image/jpeg;base64,' + toBase64(out);
}
