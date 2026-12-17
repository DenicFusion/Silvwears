export interface CloudinaryUploadResult {
  url: string;
  publicId: string;
}

export interface CloudinaryUploadOptions {
  folder?: string;
  maxDim?: number;
  quality?: number;
  onProgress?: (percent: number) => void;
  onPreviewReady?: (dataUrl: string) => void;
}

const IMAGE_EXTENSION_RE = /\.(jpe?g|png|webp|gif|avif|bmp|heic|heif)$/i;

let runtimeCloudName = '';
let runtimeUploadPreset = '';

export function setRuntimeCloudinaryConfig(
  cloudName?: string,
  uploadPreset?: string
): void {
  runtimeCloudName = typeof cloudName === 'string' ? cloudName.trim() : '';
  runtimeUploadPreset = typeof uploadPreset === 'string' ? uploadPreset.trim() : '';
}

function resolveRawCloudinaryValues(): { cloudName: string; uploadPreset: string } {
  const cloudName =
    runtimeCloudName || String(import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || '').trim();
  const uploadPreset =
    runtimeUploadPreset ||
    String(import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || '').trim();
  return { cloudName, uploadPreset };
}

export function isCloudinaryConfigured(): boolean {
  const { cloudName, uploadPreset } = resolveRawCloudinaryValues();
  return Boolean(
    cloudName &&
      cloudName !== 'YOUR_CLOUD_NAME' &&
      uploadPreset &&
      uploadPreset !== 'YOUR_PRESET_NAME'
  );
}

function getCloudinaryConfig(): { cloudName: string; uploadPreset: string } {
  const { cloudName, uploadPreset } = resolveRawCloudinaryValues();

  if (!isCloudinaryConfigured()) {
    throw new Error(
      'Cloudinary is not configured yet. Add your Cloud Name and Unsigned Upload Preset in Admin → API Keys.'
    );
  }

  return { cloudName, uploadPreset };
}

function assertImageFile(file: File): void {
  const hasImageMime = Boolean(file.type && file.type.startsWith('image/'));
  const hasImageExt = IMAGE_EXTENSION_RE.test(file.name || '');
  if (!hasImageMime && !hasImageExt) {
    throw new Error(
      `"${file.name || 'Selected file'}" is not an image. Please choose a JPEG, PNG, or WebP image file.`
    );
  }
  if (file.type && !file.type.startsWith('image/')) {
    throw new Error(
      `"${file.name || 'Selected file'}" (${file.type}) is not an image file.`
    );
  }
}

async function resizeImageToJpeg(
  file: File,
  maxDim: number = 1400,
  quality: number = 0.85
): Promise<{ blob: Blob; dataUrl: string }> {
  const renderCanvas = (
    source: CanvasImageSource,
    width: number,
    height: number
  ): HTMLCanvasElement => {
    const scale = Math.min(1, maxDim / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not process image in this browser.');
    }
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas;
  };

  let canvas: HTMLCanvasElement;
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      try {
        canvas = renderCanvas(bitmap, bitmap.width, bitmap.height);
      } finally {
        bitmap.close();
      }
    } catch {
      canvas = await decodeViaImageElement(file, renderCanvas);
    }
  } else {
    canvas = await decodeViaImageElement(file, renderCanvas);
  }

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) resolve(result);
        else reject(new Error('Could not encode image as JPEG.'));
      },
      'image/jpeg',
      quality
    );
  });

  return { blob, dataUrl };
}

async function decodeViaImageElement(
  file: File,
  renderCanvas: (
    source: CanvasImageSource,
    width: number,
    height: number
  ) => HTMLCanvasElement
): Promise<HTMLCanvasElement> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () =>
        reject(new Error('Could not decode selected image file.'));
      el.src = objectUrl;
    });
    return renderCanvas(
      img,
      img.naturalWidth || img.width,
      img.naturalHeight || img.height
    );
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function uploadToCloudinary(
  file: File,
  options: CloudinaryUploadOptions = {}
): Promise<CloudinaryUploadResult> {
  assertImageFile(file);
  const { cloudName, uploadPreset } = getCloudinaryConfig();

  const { blob, dataUrl } = await resizeImageToJpeg(
    file,
    options.maxDim ?? 1400,
    options.quality ?? 0.85
  );
  options.onPreviewReady?.(dataUrl);

  const formData = new FormData();
  const baseName = (file.name || 'image').replace(/\.[^.]+$/, '');
  formData.append('file', blob, `${baseName}.jpg`);
  formData.append('upload_preset', uploadPreset);
  const folder =
    options.folder === undefined ? 'silvwears/products' : options.folder.trim();
  if (folder) {
    formData.append('folder', folder);
  }

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`;

  return new Promise<CloudinaryUploadResult>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        const pct = Math.min(100, Math.round((event.loaded / event.total) * 100));
        options.onProgress?.(pct);
      }
    };

    xhr.onload = () => {
      let parsed: Record<string, unknown> | null = null;
      try {
        parsed = xhr.responseText
          ? (JSON.parse(xhr.responseText) as Record<string, unknown>)
          : null;
      } catch {
        parsed = null;
      }

      if (xhr.status >= 200 && xhr.status < 300 && parsed) {
        const secureUrl =
          typeof parsed.secure_url === 'string' ? parsed.secure_url : '';
        const publicId =
          typeof parsed.public_id === 'string' ? parsed.public_id : '';
        if (secureUrl && publicId) {
          options.onProgress?.(100);
          resolve({ url: secureUrl, publicId });
          return;
        }
      }

      const errObj =
        parsed && typeof parsed.error === 'object' && parsed.error !== null
          ? (parsed.error as { message?: unknown })
          : null;
      const errMsg =
        errObj && typeof errObj.message === 'string'
          ? errObj.message
          : `Cloudinary upload failed (HTTP ${xhr.status || 'network error'}).`;
      reject(new Error(errMsg));
    };

    xhr.onerror = () => {
      reject(
        new Error(
          'Network error uploading image to Cloudinary. Check your connection and try again.'
        )
      );
    };

    xhr.onabort = () => {
      reject(new Error('Image upload was canceled.'));
    };

    xhr.send(formData);
  });
}

export async function uploadRequestPhoto(file: File): Promise<string> {
  assertImageFile(file);
  if (isCloudinaryConfigured()) {
    try {
      const res = await uploadToCloudinary(file, {
        folder: 'silvwears/requests',
        maxDim: 1200,
        quality: 0.8,
      });
      return res.url;
    } catch {
      // Fall back cleanly to compressed inline JPEG if Cloudinary preset rejects unsigned folder
    }
  }

  let { dataUrl } = await resizeImageToJpeg(file, 900, 0.74);
  if (dataUrl.length > 190_000) {
    ({ dataUrl } = await resizeImageToJpeg(file, 680, 0.6));
  }
  if (dataUrl.length > 250_000) {
    ({ dataUrl } = await resizeImageToJpeg(file, 520, 0.5));
  }
  return dataUrl;
}

export async function uploadRemoteDataUrlToCloudinary(
  dataUrl: string,
  filenameBase: string = 'color-variant'
): Promise<CloudinaryUploadResult> {
  const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
  if (!match) {
    throw new Error('Invalid image data for upload.');
  }
  const mime = match[1];
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const safeName = filenameBase.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 40) || 'color-variant';
  const file = new File([bytes], `${safeName}.${ext}`, { type: mime });
  return uploadToCloudinary(file, {
    folder: 'silvwears/products',
    maxDim: 1400,
    quality: 0.86,
  });
}

/**
 * Loads an https:// or data: URL onto an HTML canvas and returns a compact
 * JPEG data URL so Gemini analysis doesn't fail on strict CDN transforms or
 * slow server-side downloads. Returns null silently if CORS blocks drawing.
 */
export async function compressImageUrlToDataUrl(
  url: string,
  maxDim: number = 768,
  quality: number = 0.74
): Promise<string | null> {
  const clean = (url || '').trim();
  if (!clean) return null;
  if (clean.startsWith('data:image/') && clean.length < 180_000) {
    return clean;
  }

  return new Promise<string | null>((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = (res: string | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(res);
    };
    const timer = window.setTimeout(() => finish(null), 5000);

    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          finish(null);
          return;
        }
        const scale = Math.min(1, maxDim / Math.max(w, h));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(null);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        finish(canvas.toDataURL('image/jpeg', quality));
      } catch {
        finish(null);
      }
    };
    img.onerror = () => finish(null);
    img.src = clean;
  });
}

