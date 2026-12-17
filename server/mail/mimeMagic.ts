export interface DetectedFileType {
  mimeType: string;
  extension: string;
  isImage: boolean;
}

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/bmp': 'bmp',
  'image/tiff': 'tiff',
  'image/avif': 'avif',
  'image/heic': 'heic',
  'application/pdf': 'pdf',
  'application/zip': 'zip',
  'application/x-zip-compressed': 'zip',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'application/msword': 'doc',
  'application/vnd.ms-excel': 'xls',
  'application/json': 'json',
  'text/plain': 'txt',
  'text/csv': 'csv',
  'text/html': 'html',
  'text/calendar': 'ics',
  'audio/mpeg': 'mp3',
  'video/mp4': 'mp4',
  'application/gzip': 'gz',
};

function matchesPrefix(buf: Buffer, bytes: number[], offset = 0): boolean {
  if (buf.length < offset + bytes.length) return false;
  for (let i = 0; i < bytes.length; i++) {
    if (buf[offset + i] !== bytes[i]) return false;
  }
  return true;
}

function matchesAscii(buf: Buffer, str: string, offset = 0): boolean {
  if (buf.length < offset + str.length) return false;
  return buf.subarray(offset, offset + str.length).toString('ascii') === str;
}

/**
 * Inspects file magic bytes to accurately detect MIME type & extension even when
 * senders supply generic application/octet-stream or omit filenames.
 */
export function detectMagicFileType(
  buffer: Buffer,
  declaredMime?: string,
  filename?: string
): DetectedFileType {
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (matchesPrefix(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { mimeType: 'image/png', extension: 'png', isImage: true };
  }

  // JPEG: FF D8 FF
  if (matchesPrefix(buffer, [0xff, 0xd8, 0xff])) {
    return { mimeType: 'image/jpeg', extension: 'jpg', isImage: true };
  }

  // GIF: GIF87a / GIF89a
  if (matchesAscii(buffer, 'GIF87a') || matchesAscii(buffer, 'GIF89a')) {
    return { mimeType: 'image/gif', extension: 'gif', isImage: true };
  }

  // WEBP: RIFF....WEBP
  if (matchesAscii(buffer, 'RIFF', 0) && matchesAscii(buffer, 'WEBP', 8)) {
    return { mimeType: 'image/webp', extension: 'webp', isImage: true };
  }

  // BMP: BM
  if (matchesAscii(buffer, 'BM', 0)) {
    return { mimeType: 'image/bmp', extension: 'bmp', isImage: true };
  }

  // PDF: %PDF-
  if (matchesAscii(buffer, '%PDF-', 0)) {
    return { mimeType: 'application/pdf', extension: 'pdf', isImage: false };
  }

  // GZIP: 1F 8B
  if (matchesPrefix(buffer, [0x1f, 0x8b])) {
    return { mimeType: 'application/gzip', extension: 'gz', isImage: false };
  }

  // ZIP / OOXML (DOCX, XLSX, PPTX): PK 03 04
  if (matchesPrefix(buffer, [0x50, 0x4b, 0x03, 0x04])) {
    const sample = buffer.subarray(0, Math.min(buffer.length, 4096)).toString('latin1');
    const lowerName = (filename || '').toLowerCase();
    if (sample.includes('word/') || lowerName.endsWith('.docx')) {
      return {
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        extension: 'docx',
        isImage: false,
      };
    }
    if (sample.includes('xl/') || lowerName.endsWith('.xlsx')) {
      return {
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        extension: 'xlsx',
        isImage: false,
      };
    }
    if (sample.includes('ppt/') || lowerName.endsWith('.pptx')) {
      return {
        mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        extension: 'pptx',
        isImage: false,
      };
    }
    return { mimeType: 'application/zip', extension: 'zip', isImage: false };
  }

  // ISO BMFF / HEIC / AVIF / MP4 (ftyp at offset 4)
  if (matchesAscii(buffer, 'ftyp', 4)) {
    const brand = buffer.subarray(8, 12).toString('ascii').toLowerCase();
    if (['heic', 'heix', 'hevc', 'mif1'].includes(brand)) {
      return { mimeType: 'image/heic', extension: 'heic', isImage: true };
    }
    if (brand === 'avif') {
      return { mimeType: 'image/avif', extension: 'avif', isImage: true };
    }
    return { mimeType: 'video/mp4', extension: 'mp4', isImage: false };
  }

  // MP3: ID3 or FF FB
  if (matchesAscii(buffer, 'ID3', 0) || matchesPrefix(buffer, [0xff, 0xfb])) {
    return { mimeType: 'audio/mpeg', extension: 'mp3', isImage: false };
  }

  // Text-based formats check (only if mostly printable UTF-8)
  const headText = buffer
    .subarray(0, Math.min(buffer.length, 512))
    .toString('utf8')
    .trimStart();

  if (headText.startsWith('BEGIN:VCALENDAR')) {
    return { mimeType: 'text/calendar', extension: 'ics', isImage: false };
  }
  if (/^<\?xml/i.test(headText) && /<svg\b/i.test(headText)) {
    return { mimeType: 'image/svg+xml', extension: 'svg', isImage: true };
  }
  if (/^<svg\b/i.test(headText)) {
    return { mimeType: 'image/svg+xml', extension: 'svg', isImage: true };
  }

  const cleanDeclared = (declaredMime || '').split(';')[0]?.trim().toLowerCase() || '';
  if (cleanDeclared && cleanDeclared !== 'application/octet-stream') {
    const ext = MIME_TO_EXT[cleanDeclared] || extensionFromFilename(filename) || 'bin';
    return {
      mimeType: cleanDeclared,
      extension: ext,
      isImage: cleanDeclared.startsWith('image/'),
    };
  }

  const fnExt = extensionFromFilename(filename);
  if (fnExt) {
    const matchedMime =
      Object.entries(MIME_TO_EXT).find(([, e]) => e === fnExt)?.[0] ||
      'application/octet-stream';
    return {
      mimeType: matchedMime,
      extension: fnExt,
      isImage: matchedMime.startsWith('image/'),
    };
  }

  // Plain text fallback if no binary control chars in head
  if (buffer.length > 0 && isLikelyPrintableText(buffer.subarray(0, 512))) {
    return { mimeType: 'text/plain', extension: 'txt', isImage: false };
  }

  return { mimeType: 'application/octet-stream', extension: 'bin', isImage: false };
}

function isLikelyPrintableText(slice: Buffer): boolean {
  for (let i = 0; i < slice.length; i++) {
    const b = slice[i];
    if (b === 0) return false;
    if (b < 0x09) return false;
    if (b > 0x0d && b < 0x20) return false;
  }
  return true;
}

export function extensionFromFilename(filename?: string): string {
  if (!filename) return '';
  const clean = filename.trim().split('/').pop()?.split('\\').pop() || '';
  const dot = clean.lastIndexOf('.');
  if (dot <= 0 || dot === clean.length - 1) return '';
  return clean.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10);
}

/**
 * Ensures an attachment always has a readable filename with a valid extension matching
 * its true detected MIME type (never nameless or stuck as attachment.bin).
 */
export function resolveSafeAttachmentFilename(
  rawFilename: string | undefined,
  detected: DetectedFileType,
  fallbackIndex: number = 1
): string {
  const sanitized = String(rawFilename || '')
    .replace(/[\r\n/\\<>:"|?*]+/g, '_')
    .trim()
    .slice(0, 120);

  const ext = detected.extension || 'bin';
  if (!sanitized || /^attachment(\.bin)?$/i.test(sanitized)) {
    const label = detected.isImage
      ? `image-${fallbackIndex}`
      : ext === 'pdf'
      ? `document-${fallbackIndex}`
      : `file-${fallbackIndex}`;
    return `${label}.${ext}`;
  }

  const currentExt = extensionFromFilename(sanitized);
  if (!currentExt || (currentExt === 'bin' && ext !== 'bin')) {
    const base = sanitized.replace(/\.bin$/i, '');
    return `${base}.${ext}`;
  }

  return sanitized;
}
