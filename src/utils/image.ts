const MAX_SCAN_DIMENSION = 1024;
const SCAN_JPEG_QUALITY = 0.78;
const MAX_THUMB_DIMENSION = 480;
const THUMB_JPEG_QUALITY = 0.68;

export interface PreparedImage {
  dataUrl: string;
  base64: string;
  mimeType: 'image/jpeg';
  thumbnailUrl: string;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not read the selected image file.'));
    img.src = src;
  });
}

function resizeToJpeg(img: HTMLImageElement, maxDim: number, quality: number): string {
  const naturalWidth = img.naturalWidth || img.width;
  const naturalHeight = img.naturalHeight || img.height;
  if (!naturalWidth || !naturalHeight) {
    throw new Error('Selected photo appears empty.');
  }

  let width = naturalWidth;
  let height = naturalHeight;
  if (width > maxDim || height > maxDim) {
    const scale = maxDim / Math.max(width, height);
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Your browser could not process this photo.');
  }
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', quality);
}

export async function prepareFileForScan(file: File): Promise<PreparedImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a photo file (JPEG, PNG, or WebP).');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(objectUrl);
    const dataUrl = resizeToJpeg(img, MAX_SCAN_DIMENSION, SCAN_JPEG_QUALITY);
    const thumbnailUrl = resizeToJpeg(img, MAX_THUMB_DIMENSION, THUMB_JPEG_QUALITY);
    return {
      dataUrl,
      base64: dataUrl.replace(/^data:image\/jpeg;base64,/, ''),
      mimeType: 'image/jpeg',
      thumbnailUrl,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function prepareVideoFrameForScan(video: HTMLVideoElement): Promise<PreparedImage> {
  if (!video.videoWidth || !video.videoHeight) {
    throw new Error('Camera feed is still starting. Please wait a second and try again.');
  }
  const maxDim = MAX_SCAN_DIMENSION;
  let width = video.videoWidth;
  let height = video.videoHeight;
  if (width > maxDim || height > maxDim) {
    const scale = maxDim / Math.max(width, height);
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not capture frame from camera.');
  }
  ctx.drawImage(video, 0, 0, width, height);
  const dataUrl = canvas.toDataURL('image/jpeg', SCAN_JPEG_QUALITY);

  const thumbScale = Math.min(1, MAX_THUMB_DIMENSION / Math.max(width, height));
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = Math.max(1, Math.round(width * thumbScale));
  thumbCanvas.height = Math.max(1, Math.round(height * thumbScale));
  const thumbCtx = thumbCanvas.getContext('2d');
  thumbCtx?.drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
  const thumbnailUrl = thumbCanvas.toDataURL('image/jpeg', THUMB_JPEG_QUALITY);

  return {
    dataUrl,
    base64: dataUrl.replace(/^data:image\/jpeg;base64,/, ''),
    mimeType: 'image/jpeg',
    thumbnailUrl,
  };
}

export async function prepareUrlForScan(url: string): Promise<PreparedImage> {
  const img = await loadImage(url);
  const dataUrl = resizeToJpeg(img, MAX_SCAN_DIMENSION, SCAN_JPEG_QUALITY);
  const thumbnailUrl = url.startsWith('/') ? url : resizeToJpeg(img, MAX_THUMB_DIMENSION, THUMB_JPEG_QUALITY);
  return {
    dataUrl,
    base64: dataUrl.replace(/^data:image\/jpeg;base64,/, ''),
    mimeType: 'image/jpeg',
    thumbnailUrl,
  };
}
