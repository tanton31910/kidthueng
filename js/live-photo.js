// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 杨振 (portable_live_photo/apple.py, from the LiveCanvas project)
// Changed for ตู้คิดถึง, 30 Dec 2569: ported from Python to JavaScript so it runs in the browser. It writes
// the MOV straight from the pictures of the phone's own H.264 encoder (the original changed a file made by
// ffmpeg), writes the whole Exif block itself, and packs the pair into the zip. Licence and notice:
// site/vendor/portable-live-photo-LICENSE.txt, site/vendor/portable-live-photo-NOTICE.txt.
//
// An iPhone Live Photo made in the page: one JPEG and one MOV that carry the same content identifier.
// Pure and DOM-free (unit-tested in Node); nothing here touches the network.
//
// The formula is the one the owner tried on his iPhone on 30 Dec 2569 (LIVE badge in Photos, posted to
// TikTok; desk/bridge/tasks/2026-12-30-kidthueng-live-photo-video-9x16-claude.md). Keep the bytes as they
// are: the iPhone says nothing when it does not accept a pair, it only shows a still picture.
//   JPEG: Exif with Apple's maker note, whose tag 0x0011 is the identifier; no orientation; the size of the video;
//         nothing else about the picture (browsers add a colour profile, always sRGB here, which Exif says as well).
//   MOV:  60000 units a second; com.apple.quicktime.content.identifier = the identifier; a second track of
//         timed metadata with com.apple.quicktime.still-image-time at the cover; no sound.
//   Zip:  IMG_LIVE.pvt/{IMG_LIVE.JPG, IMG_LIVE.MOV, metadata.plist}, stored. The Files app opens the
//         unpacked IMG_LIVE.pvt as one Live Photo, and Photos keeps it as one.
//
// newContentId() -> 'XXXXXXXX-XXXX-4XXX-XXXX-XXXXXXXXXXXX'
// livePhotoJpeg(bytes, {id, width, height}) -> Uint8Array: the same JPEG with the Exif block above.
// livePhotoMov({id, video, coverFrame}) -> Uint8Array
//   video: {width, height, fps, avcC, frames: [{data, key, timestamp}], colorSpace}: what VideoEncoder
//   gave ('avc' format), in showing order (no B-frames; anything else throws, a wrong file is worse than none).
//   coverFrame: number of the picture that is the same as the JPEG.
// livePhotoZip({jpeg, mov, date}) -> Uint8Array, to be saved as LIVE_ZIP_NAME.

/** The file the four steps on the screen talk about (copy.js liveSteps). */
export const LIVE_ZIP_NAME = 'IMG_LIVE.pvt.zip';

const CONTENT_KEY = 'com.apple.quicktime.content.identifier';
const STILL_TIME_KEY = 'com.apple.quicktime.still-image-time';
/** The one sample of the still-image-time track: 9 bytes long, key 1, value 0. */
const STILL_TIME_SAMPLE = [0, 0, 0, 9, 0, 0, 0, 1, 0];
/** Units a second of the movie; the cover's place is counted in these. */
const MOVIE_SCALE = 60000;
/** Units for one picture in the video track. */
const FRAME_UNITS = 1024;
const PLIST =
  '<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">' +
  '<plist version="1.0"><dict><key>PFVideoComplementMetadataVersionKey</key><string>1</string></dict></plist>\n';

// ---------- bytes ----------

/** One Uint8Array out of byte arrays, numbers (one byte each) and plain ASCII text. */
function join(...parts) {
  const list = parts.map((p) => (typeof p === 'string' ? Uint8Array.from(p, (c) => c.charCodeAt(0)) : typeof p === 'number' ? [p] : p));
  const out = new Uint8Array(list.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of list) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

const u16 = (...values) => values.flatMap((v) => [(v >>> 8) & 255, v & 255]);
const u32 = (...values) => values.flatMap((v) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]);
const zeros = (n) => new Uint8Array(n);

/** A QuickTime atom: size, four-letter type, contents. */
function atom(type, ...parts) {
  const body = join(...parts);
  return join(u32(body.length + 8), type, body);
}

/** An atom whose contents start with a version (0) and flags. */
const full = (type, flags, ...parts) => atom(type, u32(flags), ...parts);

// ---------- the identifier ----------

/** A new identifier for one pair (random UUID, capital letters as Apple writes it). */
export function newContentId() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// ---------- the still picture ----------

/** Apple's maker note with one entry: tag 0x0011 (content identifier), text. */
export function appleMakerNote(id) {
  return join('Apple iOS\0\0\x01MM', u16(1), u16(0x0011, 2), u32(id.length + 1, 32), u32(0), id, 0);
}

/** The Exif segment of the JPEG, laid out like the file that worked (places count from the TIFF header). */
function exifSegment({ id, width, height }) {
  const ASCII = 2;
  const SHORT = 3;
  const LONG = 4;
  const RATIO = 5;
  const RAW = 7;
  const entry = (tag, type, count, value) => join(u16(tag, type), u32(count), value);
  const make = 'Apple\0';
  const model = 'LiveCanvas\0';
  const note = join(appleMakerNote(id), 0);
  const ifd0 = 8;
  const makeAt = ifd0 + 2 + 7 * 12 + 4;
  const modelAt = makeAt + make.length;
  const ratioAt = modelAt + model.length + 1; // values start at an even place
  const exifAt = ratioAt + 16;
  const noteAt = exifAt + 2 + 7 * 12 + 4;
  const tiff = join(
    'MM\0*', u32(ifd0),
    u16(7),
    entry(0x010f, ASCII, make.length, u32(makeAt)),
    entry(0x0110, ASCII, model.length, u32(modelAt)),
    entry(0x011a, RATIO, 1, u32(ratioAt)),
    entry(0x011b, RATIO, 1, u32(ratioAt + 8)),
    entry(0x0128, SHORT, 1, u16(1, 0)),
    entry(0x0213, SHORT, 1, u16(1, 0)),
    entry(0x8769, LONG, 1, u32(exifAt)),
    u32(0),
    make, model, 0,
    u32(1, 1), u32(1, 1), // 1 x 1: the pixels are square
    u16(7),
    entry(0x9000, RAW, 4, '0232'),
    entry(0x9101, RAW, 4, [1, 2, 3, 0]),
    entry(0x927c, RAW, note.length, u32(noteAt)),
    entry(0xa000, RAW, 4, '0100'),
    entry(0xa001, SHORT, 1, u16(1, 0)),
    entry(0xa002, SHORT, 1, u16(width, 0)),
    entry(0xa003, SHORT, 1, u16(height, 0)),
    u32(0),
    note,
  );
  return join(u16(0xffe1), u16(2 + 6 + tiff.length), 'Exif\0\0', tiff);
}

/** JPEG blocks that only talk about the picture: Exif and XMP, the colour profile, photo notes. */
const ABOUT = [0xe1, 0xe2, 0xed];

/**
 * The JPEG with the Exif block of the pair and none of the notes the browser wrote (they can say another
 * size or orientation, and the file that worked had none). The picture itself is copied as it is.
 */
export function livePhotoJpeg(bytes, { id, width, height }) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error('livePhotoJpeg: not a JPEG');
  const head = []; // the JFIF header, which must stay first
  const rest = [];
  let at = 2;
  while (at < bytes.length) {
    if (bytes[at] !== 0xff) throw new Error(`livePhotoJpeg: not a JPEG segment at ${at}`);
    const marker = bytes[at + 1];
    if (marker === 0xda) break; // the picture data: everything from here is copied in one piece
    const end = at + 2 + ((bytes[at + 2] << 8) | bytes[at + 3]);
    const segment = bytes.subarray(at, end);
    if (marker === 0xe0 && !rest.length) head.push(segment);
    else if (!ABOUT.includes(marker)) rest.push(segment);
    at = end;
  }
  return join([0xff, 0xd8], ...head, exifSegment({ id, width, height }), ...rest, bytes.subarray(at));
}

// ---------- the moving part ----------

const MATRIX = u32(0x00010000, 0, 0, 0, 0x00010000, 0, 0, 0, 0x40000000);
const pascal = (text) => join(text.length, text);

// WebCodecs colour names -> the numbers in the file (ITU-T H.273). No word from the encoder: the pictures
// come from a canvas, which is sRGB, with the usual HD matrix.
const PRIMARIES = { bt709: 1, bt470bg: 5, smpte170m: 6, bt2020: 9, smpte432: 12 };
const TRANSFER = { bt709: 1, smpte170m: 6, linear: 8, 'iec61966-2-1': 13, pq: 16, hlg: 18 };
const COLOR_MATRIX = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6, 'bt2020-ncl': 9 };

function videoTrack({ video, movieDuration, mediaAt }) {
  const { width, height, fps, frames, avcC, colorSpace } = video;
  const c = colorSpace || {};
  const colr = atom('colr', 'nclc', u16(PRIMARIES[c.primaries] ?? 1, TRANSFER[c.transfer] ?? 13, COLOR_MATRIX[c.matrix] ?? 1));
  const avc1 = atom(
    'avc1',
    zeros(6), u16(1), // the first data reference
    u32(0, 0), // version, vendor
    u32(512, 512), // quality, as in the file that worked
    u16(width, height),
    u32(72 << 16, 72 << 16), // dots an inch
    u32(0), u16(1), zeros(32), u16(24, 0xffff),
    atom('avcC', avcC),
    colr,
  );
  const keys = frames.flatMap((f, i) => (f.key ? [i + 1] : []));
  const stbl = atom(
    'stbl',
    full('stsd', 0, u32(1), avc1),
    full('stts', 0, u32(1, frames.length, FRAME_UNITS)),
    full('stss', 0, u32(keys.length, ...keys)),
    full('stsc', 0, u32(1, 1, frames.length, 1)), // all pictures in one piece
    full('stsz', 0, u32(0, frames.length, ...frames.map((f) => f.data.length))),
    full('stco', 0, u32(1, mediaAt)),
  );
  return atom(
    'trak',
    full('tkhd', 3, u32(0, 0, 1, 0, movieDuration), zeros(8), u16(0, 0, 0, 0), MATRIX, u16(width, 0, height, 0)),
    atom('edts', full('elst', 0, u32(1, movieDuration, 0), u16(1, 0))),
    atom(
      'mdia',
      full('mdhd', 0, u32(0, 0, fps * FRAME_UNITS, frames.length * FRAME_UNITS), u16(0x7fff, 0)),
      full('hdlr', 0, 'mhlrvide', zeros(12), pascal('VideoHandler')),
      atom(
        'minf',
        full('vmhd', 1, zeros(8)),
        full('hdlr', 0, 'dhlrurl ', zeros(12), pascal('DataHandler')),
        atom('dinf', full('dref', 0, u32(1), full('url ', 1))),
        stbl,
      ),
    ),
  );
}

/** The movie's one note: com.apple.quicktime.content.identifier. */
function contentIdentifierMeta(id) {
  return atom(
    'meta',
    full('hdlr', 0, zeros(4), 'mdta', zeros(12), zeros(2)),
    full('keys', 0, u32(1), u32(8 + CONTENT_KEY.length), 'mdta', CONTENT_KEY),
    atom('ilst', atom('\0\0\0\x01', atom('data', u32(1, 0), id))),
  );
}

/** Timed metadata: nothing up to the cover, then one sample with still-image-time, one picture long. */
function stillTimeTrack({ coverUnits, pictureUnits, sampleAt }) {
  const edits = [...(coverUnits ? [[coverUnits, 0xffffffff]] : []), [pictureUnits, 0]];
  const keyd = atom('keyd', 'mdta', STILL_TIME_KEY);
  const dtyp = full('dtyp', 0, u32(0x41)); // a signed 8-bit number
  const mebx = atom('mebx', zeros(6), u16(1), atom('keys', u32(8 + keyd.length + dtyp.length, 1), keyd, dtyp));
  return atom(
    'trak',
    full('tkhd', 0x0f, u32(0, 0, 2, 0, coverUnits + pictureUnits), zeros(8), u16(0, 0, 0, 0), MATRIX, u32(0, 0)),
    atom('edts', full('elst', 0, u32(edits.length), ...edits.map(([length, from]) => join(u32(length, from), u16(1, 0))))),
    atom('tref', atom('cdsc', u32(1))), // it describes the video track
    atom(
      'mdia',
      full('mdhd', 0, u32(0, 0, MOVIE_SCALE, pictureUnits), u16(0x55c4, 0)),
      full('hdlr', 0, 'mhlrmetaappl', u32(1, 0), pascal('Core Media Metadata')),
      atom(
        'minf',
        atom('gmhd', full('gmin', 0, u16(0x0040, 0x8000, 0x8000, 0x8000, 0, 0))),
        full('hdlr', 0, 'dhlralisappl', u32(0, 0), pascal('Core Media Data Handler')),
        atom('dinf', full('dref', 0, u32(1), full('alis', 1))),
        atom(
          'stbl',
          full('stsd', 0, u32(1), mebx),
          full('stts', 0, u32(1, 1, pictureUnits)),
          full('stsc', 0, u32(1, 1, 1, 1)),
          full('stsz', 0, u32(0, 1, STILL_TIME_SAMPLE.length)),
          full('stco', 0, u32(1, sampleAt)),
        ),
      ),
    ),
  );
}

/**
 * Whether picture i stands i pictures after the first one. Order alone is not enough: the MOV counts every
 * picture as equally long while the MP4 keeps the times it was given, so a late one puts the two and the cover apart.
 */
export function onTheClock(frames, fps) {
  const step = 1e6 / fps;
  return frames.every((f, i) => Math.abs(f.timestamp - frames[0].timestamp - i * step) < step / 2);
}

/** The MOV of the pair. See the top of this file. */
export function livePhotoMov({ id, video, coverFrame }) {
  const { fps, frames, avcC } = video;
  if (!frames.length) throw new Error('livePhotoMov: no pictures');
  if (!avcC || !avcC.length) throw new Error('livePhotoMov: no encoder settings (avcC)');
  if (frames.some((f, i) => i > 0 && f.timestamp <= frames[i - 1].timestamp)) throw new Error('livePhotoMov: the pictures are not in showing order');
  if (!onTheClock(frames, fps)) throw new Error('livePhotoMov: the pictures are not on the clock');

  const units = (pictures) => Math.round((pictures * MOVIE_SCALE) / fps);
  const head = join(atom('ftyp', 'qt  ', u32(0x200), 'qt  '), atom('wide'));
  const mdat = atom('mdat', ...frames.map((f) => f.data), STILL_TIME_SAMPLE);
  const mediaAt = head.length + 8;
  const movieDuration = units(frames.length);
  const moov = atom(
    'moov',
    full('mvhd', 0, u32(0, 0, MOVIE_SCALE, movieDuration, 0x00010000), u16(0x0100), zeros(10), MATRIX, zeros(24), u32(3)),
    videoTrack({ video, movieDuration, mediaAt }),
    atom('udta', atom('\xa9swr', u16('kidthueng'.length, 0x55c4), 'kidthueng')),
    contentIdentifierMeta(id),
    stillTimeTrack({
      coverUnits: units(Math.min(coverFrame, frames.length - 1)),
      pictureUnits: Math.max(1, units(1)),
      sampleAt: head.length + mdat.length - STILL_TIME_SAMPLE.length,
    }),
  );
  return join(head, mdat, moov);
}

// ---------- the package ----------

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A zip of stored files (already-compressed pictures gain nothing), fields as in the file that worked. */
function storedZip(files, date) {
  const le16 = (...values) => values.flatMap((v) => [v & 255, (v >>> 8) & 255]);
  const le32 = (...values) => values.flatMap((v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]);
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const local = [];
  const central = [];
  let at = 0;
  for (const { name, data } of files) {
    const common = [...le16(20, 0, 0, time, day), ...le32(crc32(data), data.length, data.length), ...le16(name.length, 0)];
    const header = join('PK\x03\x04', common, name);
    local.push(header, data);
    // 0x0314: made on Unix, zip 2.0; 0x81a40000: a plain file its owner can read and write.
    central.push(join('PK\x01\x02', le16(0x0314), common, le16(0, 0, 0), le32(0x81a40000, at), name));
    at += header.length + data.length;
  }
  const list = join(...central);
  return join(...local, list, 'PK\x05\x06', le16(0, 0, files.length, files.length), le32(list.length, at), le16(0));
}

/** The pair as IMG_LIVE.pvt in a zip. */
export function livePhotoZip({ jpeg, mov, date = new Date() }) {
  return storedZip(
    [
      { name: 'IMG_LIVE.pvt/IMG_LIVE.JPG', data: jpeg },
      { name: 'IMG_LIVE.pvt/IMG_LIVE.MOV', data: mov },
      { name: 'IMG_LIVE.pvt/metadata.plist', data: join(PLIST) },
    ],
    date,
  );
}
