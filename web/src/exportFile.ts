export function downloadFile(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function canvasImage(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(file => file ? resolve(file) : reject(new Error('图片生成失败')), 'image/png');
  });
}

export function canShareImageFile() {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') {
    return false;
  }
  try {
    return navigator.canShare({ files: [new File([new Uint8Array(1)], 'nail.png', { type: 'image/png' })] });
  } catch {
    return false;
  }
}

export async function shareImageFile(file: Blob, name: string, title: string) {
  if (!canShareImageFile()) return false;
  const wrapped = new File([file], name, { type: file.type || 'image/png' });
  await navigator.share({ title, files: [wrapped] });
  return true;
}
