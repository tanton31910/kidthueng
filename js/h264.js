// What an H.264 stream says about its own colours.
//
// Brightness is stored either as 16 to 235 or as 0 to 255 ("full range"). A player that takes one for the
// other shows the colours pale or harsh. The stream's settings (the SPS, inside the avcC box) say which one
// it is, and silence means 16 to 235 (ITU-T H.264, E.2.1, video_full_range_flag). The browser's own word can
// be wrong: on the owner's iPhone, 23 Dec 2569, Safari said full range for a clip that was not. The frame's
// red #D21F3C was stored as Y 77 Cb 123 Cr 206, which is that red only when read as 16 to 235.
//
// streamFullRange(avcC) -> true | false | null (settings that cannot be read)
// withTrueRange(decoderConfig) -> the same config with colorSpace.fullRange as the stream has it

/** Profiles whose settings carry the colour format and scaling lists (H.264 7.3.2.1.1). */
const HIGH_PROFILES = new Set([100, 110, 122, 244, 44, 83, 86, 118, 128, 138, 139, 134, 135]);

/** Reads numbers bit by bit: u(n) plain, ue() and se() in the variable length H.264 uses. */
function bitReader(bytes) {
  // A 3 after two zeros is only there to keep the stream apart from its start marks.
  const data = [];
  let zeros = 0;
  for (const v of bytes) {
    if (zeros >= 2 && v === 3) {
      zeros = 0;
      continue;
    }
    zeros = v ? 0 : zeros + 1;
    data.push(v);
  }
  let at = 0;
  const bit = () => {
    if (at >= data.length * 8) throw new RangeError('the H.264 settings end too early');
    const v = (data[at >> 3] >> (7 - (at & 7))) & 1;
    at++;
    return v;
  };
  const u = (n) => {
    let v = 0;
    for (let i = 0; i < n; i++) v = v * 2 + bit();
    return v;
  };
  const ue = () => {
    let n = 0;
    while (!bit()) n++;
    return 2 ** n - 1 + u(n);
  };
  const se = () => {
    const k = ue();
    return k % 2 ? (k + 1) / 2 : -k / 2;
  };
  return { u, ue, se };
}

function skipScalingList(b, size) {
  let last = 8;
  let next = 8;
  for (let i = 0; i < size; i++) {
    if (next) next = (last + b.se() + 256) % 256;
    last = next || last;
  }
}

/** Walks the settings up to the range flag (H.264 7.3.2.1.1 and E.1.1). */
function rangeFlag(sps) {
  const b = bitReader(sps.subarray(1));
  const profile = b.u(8);
  b.u(16); // constraints, level
  b.ue(); // number of these settings
  if (HIGH_PROFILES.has(profile)) {
    const chroma = b.ue();
    if (chroma === 3) b.u(1);
    b.ue();
    b.ue(); // bits per sample
    b.u(1);
    if (b.u(1)) for (let i = 0; i < (chroma === 3 ? 12 : 8); i++) if (b.u(1)) skipScalingList(b, i < 6 ? 16 : 64);
  }
  b.ue();
  const order = b.ue();
  if (order === 0) b.ue();
  if (order === 1) {
    b.u(1);
    b.se();
    b.se();
    for (let n = b.ue(); n > 0; n--) b.se();
  }
  b.ue(); // reference pictures
  b.u(1);
  b.ue();
  b.ue(); // width and height
  if (!b.u(1)) b.u(1); // interlaced
  b.u(1);
  if (b.u(1)) for (let i = 0; i < 4; i++) b.ue(); // cropping
  if (!b.u(1)) return false; // nothing about how to show it
  if (b.u(1) && b.u(8) === 255) b.u(32); // pixel shape
  if (b.u(1)) b.u(1); // overscan
  if (!b.u(1)) return false; // nothing about the signal
  b.u(3);
  return b.u(1) === 1;
}

export function streamFullRange(avcC) {
  try {
    if (avcC[0] !== 1 || !(avcC[5] & 31)) return null;
    return rangeFlag(avcC.subarray(8, 8 + avcC[6] * 256 + avcC[7]));
  } catch {
    return null;
  }
}

export function withTrueRange(config) {
  const d = config.description;
  if (!d || !config.colorSpace) return config;
  const full = streamFullRange(ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(d));
  if (full === null) return config;
  const { primaries, transfer, matrix } = config.colorSpace;
  return { ...config, colorSpace: { primaries, transfer, matrix, fullRange: full } };
}
