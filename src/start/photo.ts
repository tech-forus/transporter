// A phone photo is 4 to 12 MB; the reader looks at it at 1900 px. Shrinking it here makes sending quick on a weak connection,
// keeps twelve pages under the server's limit, and turns HEIC and the like into a JPEG wherever the phone can open them.
const SIDE = 2600;
const PLAIN = /\.(jpe?g|png|webp|bmp)$/i;

export const isPhoto = (f: File) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|bmp|heic|heif|gif|avif)$/i.test(f.name);

/** The photo as a JPEG of at most 2600 px; the file itself when it is small already or cannot be opened here. */
export async function shrink(f: File): Promise<File> {
  if (!isPhoto(f) || (PLAIN.test(f.name) && f.size < 1.2 * 1024 * 1024)) return f;
  try {
    const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' });
    const k = Math.min(1, SIDE / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const g = c.getContext('2d');
    if (!g) return f;
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close?.();
    const b = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.88));
    if (!b || (PLAIN.test(f.name) && b.size >= f.size)) return f;
    return new File([b], `${f.name.replace(/\.\w+$/, '')}.jpg`, { type: 'image/jpeg', lastModified: f.lastModified });
  } catch { return f; }
}
