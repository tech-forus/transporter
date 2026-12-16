// Phone photos are often over the 5 MB upload limit and far bigger than a reviewer needs. Re-encode large images on the
// device (longest side 2000px, JPEG) so they upload, stay readable and take little database space. PDFs are untouched.
export const needsShrink = (file: File) =>
  /^image\/(jpe?g|png)$/.test(file.type) && file.size > 1_000_000 && typeof createImageBitmap === 'function';

export async function shrinkImage(file: File, maxSide = 2000): Promise<File> {
  if (!needsShrink(file)) return file;
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * k);
    canvas.height = Math.round(bmp.height * k);
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.85));
    return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' }) : file;
  } catch {
    return file; // unreadable image: the normal size check still applies
  }
}
