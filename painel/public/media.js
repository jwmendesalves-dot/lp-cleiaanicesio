// Phone-side media prep: photos shrink to 1600 px JPEG (canvas drops EXIF/GPS), videos to 720p H.264.
const MB = 1024 * 1024;
export const VIDEO_MAX = 25 * MB;       // site limit for a ready video
// shortcut: raw fallback limited to 25 MB until the build compresses video (phase 2); then 70 MB.
export const VIDEO_FALLBACK_MAX = 25 * MB;

export async function resizePhoto(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('foto'))), 'image/jpeg', 0.85));
}

export async function compressVideo(file, onProgress) {
  if (typeof VideoEncoder === 'undefined') throw new Error('sem suporte');
  const mb = await import('https://cdn.jsdelivr.net/npm/mediabunny@1.66.8/+esm');
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error('sem vídeo');
  const w = track.displayWidth, h = track.displayHeight;
  const size = Math.min(w, h) > 720 ? (w < h ? { width: 720 } : { height: 720 }) : {};
  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new mb.BufferTarget() });
  const conv = await mb.Conversion.init({
    input, output,
    video: { ...size, codec: 'avc', bitrate: 2_500_000, forceTranscode: true },
    audio: { codec: 'aac', bitrate: 128_000 },
  });
  if (!conv.isValid) throw new Error('conversão inválida');
  conv.onProgress = (p) => onProgress?.(p);
  await conv.execute();
  const out = new Blob([output.target.buffer], { type: 'video/mp4' });
  if (out.size > VIDEO_MAX) throw new Error('longo');
  return out;
}

// GitHub's blob API wants {"content": base64}; built in 3-byte-aligned chunks so big videos don't blow the stack.
export async function toBlobBody(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const parts = ['{"content":"'];
  const step = 3 * 0x4000;
  for (let i = 0; i < bytes.length; i += step) {
    let s = '';
    const sub = bytes.subarray(i, i + step);
    for (let j = 0; j < sub.length; j += 0x4000) s += String.fromCharCode.apply(null, sub.subarray(j, j + 0x4000));
    parts.push(btoa(s));
  }
  parts.push('","encoding":"base64"}');
  return new Blob(parts, { type: 'application/json' });
}
