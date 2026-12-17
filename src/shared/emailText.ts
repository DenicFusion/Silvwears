const NAMED_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  '#39': "'",
  '#x27': "'",
  ldquo: '\u201C',
  rdquo: '\u201D',
  lsquo: '\u2018',
  rsquo: '\u2019',
  mdash: '\u2014',
  ndash: '\u2013',
  hellip: '\u2026',
  bull: '\u2022',
  middot: '\u00B7',
  copy: '\u00A9',
  reg: '\u00AE',
  trade: '\u2122',
  euro: '\u20AC',
  pound: '\u00A3',
  yen: '\u00A5',
};

/**
 * Decodes HTML named, decimal, and hex entities (up to 3 passes for double-encoded mail clients).
 */
export function decodeHtmlEntities(input: string): string {
  if (!input) return '';
  let current = String(input);

  for (let pass = 0; pass < 3; pass++) {
    const next = current.replace(
      /&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|[a-zA-Z]{2,12});/g,
      (match, entity: string) => {
        const lower = entity.toLowerCase();
        if (lower in NAMED_ENTITIES) {
          return NAMED_ENTITIES[lower];
        }
        if (lower.startsWith('#x')) {
          const code = Number.parseInt(lower.slice(2), 16);
          if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
            return code === 160 ? ' ' : String.fromCodePoint(code);
          }
        } else if (lower.startsWith('#')) {
          const code = Number.parseInt(lower.slice(1), 10);
          if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
            return code === 160 ? ' ' : String.fromCodePoint(code);
          }
        }
        return match;
      }
    );
    if (next === current) break;
    current = next;
  }

  return current.replace(/\u00A0/g, ' ');
}

/**
 * Converts raw email HTML into clean, readable plain text with preserved paragraphs and URLs,
 * without ever executing HTML or leaving encoded entities behind.
 */
export function htmlEmailToCleanText(html: string): string {
  if (!html) return '';
  let text = String(html);

  // Strip script/style/head/xml comments
  text = text
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|head|title|meta|link|object|iframe)[^>]*>[\s\S]*?<\/\1>/gi, ' ');

  // Preserve href URLs on anchors when link text doesn't already display the URL
  text = text.replace(
    /<a\b[^>]*href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi,
    (_m, q1: string, q2: string, q3: string, inner: string) => {
      const href = decodeHtmlEntities((q1 || q2 || q3 || '').trim());
      const cleanInner = decodeHtmlEntities(inner.replace(/<[^>]+>/g, '')).trim();
      const safeHref = /^https?:\/\//i.test(href) || /^mailto:/i.test(href) ? href : '';
      if (!safeHref) return cleanInner;
      if (!cleanInner) return safeHref;
      if (cleanInner.includes(safeHref) || safeHref.includes(cleanInner)) {
        return cleanInner;
      }
      if (safeHref.toLowerCase().startsWith('mailto:')) {
        return cleanInner;
      }
      return `${cleanInner} (${safeHref})`;
    }
  );

  // Convert structural block tags & breaks to newlines
  text = text
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|section|article|header|footer|h[1-6]|tr|blockquote)>/gi, '\n\n')
    .replace(/<li\b[^>]*>/gi, '\n• ')
    .replace(/<hr\b[^>]*>/gi, '\n---\n');

  // Strip all remaining tags cleanly
  text = text.replace(/<[^>]+>/g, '');

  // Decode all entities and normalize whitespace
  text = decodeHtmlEntities(text);
  return normalizeEmailPlainText(text);
}

export function normalizeEmailPlainText(input: string): string {
  const decoded = decodeHtmlEntities(input || '');
  return decoded
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function extractEmailDisplayText(
  textBody?: string | null,
  htmlBody?: string | null
): string {
  const normalizedText = normalizeEmailPlainText(textBody || '');
  if (normalizedText) {
    return normalizedText;
  }
  return htmlEmailToCleanText(htmlBody || '');
}

export function splitQuotedReply(text: string): {
  main: string;
  quoted: string;
} {
  const clean = normalizeEmailPlainText(text);
  if (!clean) return { main: '', quoted: '' };

  const lines = clean.split('\n');
  let splitIdx = -1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const isGmailAttribution =
      /^On\s.+wrote:$/i.test(line) ||
      (/^On\s.+/i.test(line) &&
        i + 1 < lines.length &&
        /wrote:$/i.test(lines[i + 1].trim()));
    const isOutlookDivider =
      /^-{2,}\s*Original Message\s*-{2,}$/i.test(line) ||
      /^_{4,}$/.test(line) ||
      (/^From:\s/i.test(line) &&
        i + 1 < lines.length &&
        /^(Sent|Date|To):/i.test(lines[i + 1].trim()));

    if (isGmailAttribution || isOutlookDivider) {
      splitIdx = i;
      break;
    }

    // Contiguous block of ">" quoted lines starting after at least 1 non-empty line
    if (line.startsWith('>') && i > 0) {
      const remaining = lines.slice(i).filter((l) => l.trim().length > 0);
      if (remaining.length > 0 && remaining.every((l) => l.trim().startsWith('>'))) {
        splitIdx = i;
        break;
      }
    }
  }

  if (splitIdx === -1) {
    return { main: clean, quoted: '' };
  }

  const main = lines.slice(0, splitIdx).join('\n').trim();
  const quoted = lines.slice(splitIdx).join('\n').trim();

  if (!main) {
    return { main: clean, quoted: '' };
  }

  return { main, quoted };
}

export function makeEmailSnippet(
  textBody?: string | null,
  htmlBody?: string | null,
  maxLen: number = 140
): string {
  const full = extractEmailDisplayText(textBody, htmlBody);
  const { main } = splitQuotedReply(full);
  const singleLine = (main || full).replace(/\s+/g, ' ').trim();
  if (singleLine.length <= maxLen) return singleLine;
  return `${singleLine.slice(0, maxLen - 1).trimEnd()}…`;
}

export interface EmailTextSegment {
  type: 'text' | 'url' | 'email';
  value: string;
  href?: string;
}

const TOKEN_REGEX =
  /(https?:\/\/[^\s<>"')\]}]+|[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi;

export function tokenizeSafeLinks(text: string): EmailTextSegment[] {
  const segments: EmailTextSegment[] = [];
  let lastIdx = 0;

  for (const match of text.matchAll(TOKEN_REGEX)) {
    const rawToken = match[0];
    const startIdx = match.index ?? 0;

    if (startIdx > lastIdx) {
      segments.push({ type: 'text', value: text.slice(lastIdx, startIdx) });
    }

    // Trim trailing sentence punctuation cleanly from URLs
    let token = rawToken;
    let trailing = '';
    while (/[.,;:!?]$/.test(token)) {
      trailing = token.slice(-1) + trailing;
      token = token.slice(0, -1);
    }

    if (/^https?:\/\//i.test(token)) {
      try {
        const parsed = new URL(token);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          segments.push({ type: 'url', value: token, href: parsed.toString() });
        } else {
          segments.push({ type: 'text', value: token });
        }
      } catch {
        segments.push({ type: 'text', value: token });
      }
    } else if (token.includes('@')) {
      segments.push({ type: 'email', value: token, href: `mailto:${token}` });
    } else {
      segments.push({ type: 'text', value: token });
    }

    if (trailing) {
      segments.push({ type: 'text', value: trailing });
    }

    lastIdx = startIdx + rawToken.length;
  }

  if (lastIdx < text.length) {
    segments.push({ type: 'text', value: text.slice(lastIdx) });
  }

  return segments;
}

export function normalizeThreadSubject(raw: string): string {
  return decodeHtmlEntities(raw || '')
    .replace(/^((re|fwd?|aw|sv|vs):\s*)+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}
