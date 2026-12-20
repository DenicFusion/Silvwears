import { decodeHtmlEntities, normalizeEmailPlainText } from '../shared/emailText';

export type SafeEmailButtonTone = 'blue' | 'gold' | 'indigo';

export type SafeEmailNode =
  | { type: 'text'; value: string }
  | { type: 'br' }
  | { type: 'hr' }
  | { type: 'heading'; children: SafeEmailNode[] }
  | { type: 'block'; children: SafeEmailNode[]; spaced?: boolean }
  | { type: 'row'; cells: SafeEmailNode[][] }
  | { type: 'strong'; children: SafeEmailNode[] }
  | { type: 'em'; children: SafeEmailNode[] }
  | { type: 'underline'; children: SafeEmailNode[] }
  | { type: 'code'; value: string }
  | { type: 'list'; ordered: boolean; items: SafeEmailNode[][] }
  | { type: 'blockquote'; children: SafeEmailNode[] }
  | {
      type: 'link';
      href: string;
      label: string;
      isButton: boolean;
      buttonTone?: SafeEmailButtonTone;
      children: SafeEmailNode[];
    }
  | { type: 'image'; src: string; alt: string; isSmallIcon: boolean };

const IGNORED_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'HEAD',
  'TITLE',
  'META',
  'LINK',
  'NOSCRIPT',
  'SVG',
  'IFRAME',
  'OBJECT',
  'EMBED',
  'APPLET',
  'FORM',
  'INPUT',
  'SELECT',
  'TEXTAREA',
  'OPTION',
  'VIDEO',
  'AUDIO',
  'SOURCE',
  'TEMPLATE',
]);

const NON_BUTTON_BACKGROUNDS = new Set([
  'transparent',
  'none',
  'inherit',
  'initial',
  'unset',
  'white',
  '#fff',
  '#ffffff',
  '#f6f7f9',
  '#f7f7f7',
  '#f5f5f5',
  '#f4f4f4',
  '#fafafa',
  '#f9fafb',
  '#111522',
  '#161b2b',
  '#0d101b',
  'rgb(255, 255, 255)',
  'rgb(255,255,255)',
  'rgb(246, 247, 249)',
  'rgb(246,247,249)',
]);

export function sanitizeEmailLinkHref(raw?: string | null): string | null {
  const value = decodeHtmlEntities(String(raw || '')).trim();
  if (!value || value === '#' || value.startsWith('#')) return null;

  if (/^mailto:/i.test(value)) {
    const emailPart = value.slice(7).split('?')[0].trim();
    return emailPart.includes('@') ? value : null;
  }

  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    // Skip pure anchor-only dummy links like https://www.facebook.com/#
    if (value.endsWith('/#') && parsed.pathname === '/' && !parsed.search) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function sanitizeEmailImageSrc(raw?: string | null): string | null {
  const value = decodeHtmlEntities(String(raw || '')).trim();
  if (!value) return null;
  if (/^data:image\/(png|jpe?g|gif|webp);base64,/i.test(value)) {
    return value;
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function isHiddenElement(el: Element): boolean {
  if (el.hasAttribute('hidden')) return true;
  if (el.getAttribute('aria-hidden') === 'true') return true;
  const style = (el.getAttribute('style') || '').toLowerCase();
  if (!style) return false;
  if (/display\s*:\s*none/i.test(style)) return true;
  if (/visibility\s*:\s*hidden/i.test(style)) return true;
  if (/opacity\s*:\s*0(?:\.0+)?(?:\s*;|$)/i.test(style)) return true;
  if (/mso-hide\s*:\s*all/i.test(style)) return true;
  if (/max-height\s*:\s*0(?:px|pt)?(?:\s*;|$)/i.test(style)) return true;
  if (/font-size\s*:\s*[01](?:px|pt)?(?:\s*;|$)/i.test(style)) return true;
  return false;
}

function parsePixelDim(raw?: string | null): number | null {
  if (!raw) return null;
  const match = String(raw).trim().match(/^(\d+(?:\.\d+)?)(?:px)?$/i);
  if (!match) return null;
  return Number.parseFloat(match[1]);
}

function isTrackingPixelImage(el: Element, src: string): boolean {
  const style = el.getAttribute('style') || '';
  const widthAttr = parsePixelDim(el.getAttribute('width'));
  const heightAttr = parsePixelDim(el.getAttribute('height'));
  const widthStyle = parsePixelDim(style.match(/(?:^|;)\s*width\s*:\s*([^;]+)/i)?.[1]);
  const heightStyle = parsePixelDim(style.match(/(?:^|;)\s*height\s*:\s*([^;]+)/i)?.[1]);

  const w = widthStyle ?? widthAttr;
  const h = heightStyle ?? heightAttr;

  if ((w !== null && w <= 3) || (h !== null && h <= 3)) {
    return true;
  }

  if (/email_open_log_pic|\/open\?|track_open|pixel\.gif|beacon/i.test(src) && (w === null || w <= 10)) {
    return true;
  }

  return false;
}

function isSmallIconImage(el: Element): boolean {
  const style = el.getAttribute('style') || '';
  const w =
    parsePixelDim(style.match(/(?:^|;)\s*width\s*:\s*([^;]+)/i)?.[1]) ??
    parsePixelDim(el.getAttribute('width'));
  const h =
    parsePixelDim(style.match(/(?:^|;)\s*height\s*:\s*([^;]+)/i)?.[1]) ??
    parsePixelDim(el.getAttribute('height'));
  return Boolean((w !== null && w > 3 && w <= 40) || (h !== null && h > 3 && h <= 40));
}

function extractBackgroundColor(style: string): string | null {
  const matches = Array.from(
    style.matchAll(/(?:^|;)\s*(?:background-color|background)\s*:\s*([^;]+)/gi)
  );
  for (let i = matches.length - 1; i >= 0; i--) {
    const rawVal = matches[i][1].trim().toLowerCase();
    const token = rawVal.split(/\s+/)[0] || '';
    if (!token || NON_BUTTON_BACKGROUNDS.has(rawVal) || NON_BUTTON_BACKGROUNDS.has(token)) {
      continue;
    }
    if (token.startsWith('url(') || token.startsWith('linear-gradient')) {
      if (token.startsWith('linear-gradient')) return rawVal;
      continue;
    }
    return token;
  }
  return null;
}

function classifyButtonTone(bgColor: string | null): SafeEmailButtonTone {
  const lower = (bgColor || '').toLowerCase();
  if (lower.includes('8d9bff') || lower.includes('6366f1') || lower.includes('4f46e5')) {
    return 'indigo';
  }
  if (
    lower.includes('1877f2') ||
    lower.includes('3b7cff') ||
    lower.includes('1b74e4') ||
    lower.includes('1270e9') ||
    lower.includes('2563eb') ||
    lower.includes('1d9bf0') ||
    lower.includes('0070ba') ||
    lower.includes('blue')
  ) {
    return 'blue';
  }
  return 'gold';
}

function detectButtonAnchor(anchorEl: Element, cleanLabel: string): {
  isButton: boolean;
  tone?: SafeEmailButtonTone;
} {
  if (!cleanLabel || cleanLabel.length > 64) {
    return { isButton: false };
  }

  // 1. Check anchor element itself (class, role, inline style)
  const role = (anchorEl.getAttribute('role') || '').toLowerCase();
  const className = (anchorEl.getAttribute('class') || '').toLowerCase();
  const anchorStyle = anchorEl.getAttribute('style') || '';
  const anchorBg = extractBackgroundColor(anchorStyle);

  if (anchorBg) {
    return { isButton: true, tone: classifyButtonTone(anchorBg) };
  }
  if (
    role === 'button' ||
    /\b(btn|button|cta)\b/.test(className) ||
    (/border-radius/i.test(anchorStyle) && /padding/i.test(anchorStyle))
  ) {
    return { isButton: true, tone: 'gold' };
  }

  // 2. Check styled descendants inside <a> (e.g., Facebook wraps <table><tr><td style="background:#1877f2"><a>Confirm now</a></td></tr></table> inside outer <a>)
  const styledChildren = Array.from(anchorEl.querySelectorAll('td, th, div, span, a'));
  for (const child of styledChildren) {
    const childStyle = child.getAttribute('style') || '';
    const childBg = extractBackgroundColor(childStyle);
    if (childBg) {
      return { isButton: true, tone: classifyButtonTone(childBg) };
    }
  }

  // 3. Check immediate parent <td>/<th>/<div> if this <a> is the sole meaningful link inside it
  const parent = anchorEl.parentElement;
  if (parent && (parent.tagName === 'TD' || parent.tagName === 'TH' || parent.tagName === 'DIV')) {
    const parentText = normalizeEmailPlainText(parent.textContent || '');
    const parentLinks = parent.querySelectorAll('a');
    if (parentLinks.length === 1 && parentText.length <= 64) {
      const parentStyle = parent.getAttribute('style') || '';
      const parentBg = extractBackgroundColor(parentStyle);
      if (parentBg) {
        return { isButton: true, tone: classifyButtonTone(parentBg) };
      }
      if (/border-radius/i.test(parentStyle) && /padding/i.test(parentStyle) && /display\s*:\s*(inline-)?block/i.test(anchorStyle)) {
        return { isButton: true, tone: 'gold' };
      }
    }
  }

  return { isButton: false };
}

function isQuoteContainer(el: Element): boolean {
  const id = (el.getAttribute('id') || '').toLowerCase();
  const cls = (el.getAttribute('class') || '').toLowerCase();
  const type = (el.getAttribute('type') || '').toLowerCase();

  if (/\bgmail_quote\b/.test(cls) || /\byahoo_quoted\b/.test(cls)) return true;
  if (id === 'divrplyfwdmsg' || id === 'appendonsend') return true;
  if (el.tagName === 'BLOCKQUOTE' && (type === 'cite' || /\bgmail_quote\b/.test(cls))) {
    return true;
  }
  return false;
}

function hasRenderableContent(nodes: SafeEmailNode[]): boolean {
  for (const n of nodes) {
    if (n.type === 'text' && n.value.replace(/\u00A0/g, ' ').trim()) return true;
    if (n.type === 'image' || n.type === 'hr' || n.type === 'link') return true;
    if (n.type === 'code' && n.value.trim()) return true;
    if (n.type === 'row' && n.cells.some((c) => hasRenderableContent(c))) return true;
    if (n.type === 'list' && n.items.some((item) => hasRenderableContent(item))) return true;
    if (
      (n.type === 'block' ||
        n.type === 'heading' ||
        n.type === 'strong' ||
        n.type === 'em' ||
        n.type === 'underline' ||
        n.type === 'blockquote') &&
      hasRenderableContent(n.children)
    ) {
      return true;
    }
  }
  return false;
}

function collapseInlineBlocks(nodes: SafeEmailNode[]): SafeEmailNode[] {
  const out: SafeEmailNode[] = [];
  for (const n of nodes) {
    if (n.type === 'br' && out.length > 0 && out[out.length - 1].type === 'br') {
      continue;
    }
    out.push(n);
  }
  return out;
}

export function sanitizeHtmlToSafeEmailNodes(
  htmlBody: string,
  docFactory?: (html: string) => Document
): {
  mainNodes: SafeEmailNode[];
  quotedNodes: SafeEmailNode[];
} {
  if (!htmlBody || !htmlBody.trim()) {
    return { mainNodes: [], quotedNodes: [] };
  }

  let doc: Document;
  if (docFactory) {
    doc = docFactory(htmlBody);
  } else if (typeof DOMParser !== 'undefined') {
    doc = new DOMParser().parseFromString(htmlBody, 'text/html');
  } else {
    return { mainNodes: [], quotedNodes: [] };
  }

  const quotedNodes: SafeEmailNode[] = [];

  function walkChildren(parent: Node, insideAnchor: boolean): SafeEmailNode[] {
    const out: SafeEmailNode[] = [];
    for (const child of Array.from(parent.childNodes)) {
      out.push(...convertNode(child, insideAnchor));
    }
    return collapseInlineBlocks(out);
  }

  function convertNode(node: Node, insideAnchor: boolean): SafeEmailNode[] {
    if (node.nodeType === 3 /* TEXT_NODE */) {
      const raw = decodeHtmlEntities(node.textContent || '').replace(/\u00A0/g, ' ');
      const collapsed = raw.replace(/[ \t\r\n]+/g, ' ');
      if (!collapsed.trim()) {
        return collapsed === ' ' ? [{ type: 'text', value: ' ' }] : [];
      }
      return [{ type: 'text', value: collapsed }];
    }

    if (node.nodeType !== 1 /* ELEMENT_NODE */) {
      return [];
    }

    const el = node as Element;
    const tag = el.tagName.toUpperCase();

    if (IGNORED_TAGS.has(tag) || isHiddenElement(el)) {
      return [];
    }

    if (isQuoteContainer(el)) {
      const qChildren = walkChildren(el, false);
      if (hasRenderableContent(qChildren)) {
        quotedNodes.push({ type: 'block', children: qChildren, spaced: true });
      }
      return [];
    }

    if (tag === 'BR') return [{ type: 'br' }];
    if (tag === 'HR') return [{ type: 'hr' }];

    if (tag === 'IMG') {
      const src = sanitizeEmailImageSrc(el.getAttribute('src'));
      if (!src || isTrackingPixelImage(el, src)) return [];
      const alt = decodeHtmlEntities(el.getAttribute('alt') || '').trim();
      return [{ type: 'image', src, alt, isSmallIcon: isSmallIconImage(el) }];
    }

    if (tag === 'A') {
      const href = sanitizeEmailLinkHref(el.getAttribute('href'));
      if (insideAnchor || !href) {
        return walkChildren(el, insideAnchor);
      }

      const rawLabel = normalizeEmailPlainText(el.textContent || '');
      const children = walkChildren(el, true);
      if (!rawLabel && !hasRenderableContent(children)) {
        return [];
      }

      const hasLargeImg = children.some((c) => c.type === 'image' && !c.isSmallIcon);
      const buttonCheck = hasLargeImg
        ? { isButton: false }
        : detectButtonAnchor(el, rawLabel);

      return [
        {
          type: 'link',
          href,
          label: rawLabel || href,
          isButton: buttonCheck.isButton,
          buttonTone: buttonCheck.tone,
          children,
        },
      ];
    }

    if (tag === 'B' || tag === 'STRONG') {
      const children = walkChildren(el, insideAnchor);
      return hasRenderableContent(children) ? [{ type: 'strong', children }] : [];
    }

    if (tag === 'I' || tag === 'EM') {
      const children = walkChildren(el, insideAnchor);
      return hasRenderableContent(children) ? [{ type: 'em', children }] : [];
    }

    if (tag === 'U') {
      const children = walkChildren(el, insideAnchor);
      return hasRenderableContent(children) ? [{ type: 'underline', children }] : [];
    }

    if (tag === 'CODE' || tag === 'PRE') {
      const val = decodeHtmlEntities(el.textContent || '').trim();
      return val ? [{ type: 'code', value: val }] : [];
    }

    if (tag === 'H1' || tag === 'H2' || tag === 'H3' || tag === 'H4' || tag === 'H5' || tag === 'H6') {
      const children = walkChildren(el, insideAnchor);
      return hasRenderableContent(children) ? [{ type: 'heading', children }] : [];
    }

    if (tag === 'UL' || tag === 'OL') {
      const items: SafeEmailNode[][] = [];
      for (const li of Array.from(el.children)) {
        if (li.tagName.toUpperCase() === 'LI') {
          const liNodes = walkChildren(li, insideAnchor);
          if (hasRenderableContent(liNodes)) items.push(liNodes);
        }
      }
      return items.length > 0 ? [{ type: 'list', ordered: tag === 'OL', items }] : [];
    }

    if (tag === 'BLOCKQUOTE') {
      const children = walkChildren(el, insideAnchor);
      return hasRenderableContent(children) ? [{ type: 'blockquote', children }] : [];
    }

    if (tag === 'TR') {
      // Collect direct non-empty TD/TH cells (handling email HTML quirks where TD might nest directly)
      const directCells = Array.from(el.children).filter((c) => {
        const ct = c.tagName.toUpperCase();
        return ct === 'TD' || ct === 'TH';
      });
      if (directCells.length >= 2) {
        const nonEmptyCells: SafeEmailNode[][] = [];
        for (const cell of directCells) {
          if (isHiddenElement(cell)) continue;
          const cellNodes = walkChildren(cell, insideAnchor);
          if (hasRenderableContent(cellNodes)) {
            nonEmptyCells.push(cellNodes);
          }
        }
        if (nonEmptyCells.length === 0) return [];
        if (nonEmptyCells.length === 1) {
          return [{ type: 'block', children: nonEmptyCells[0] }];
        }
        return [{ type: 'row', cells: nonEmptyCells }];
      }
      const children = walkChildren(el, insideAnchor);
      return hasRenderableContent(children) ? children : [];
    }

    if (tag === 'TABLE' || tag === 'TBODY' || tag === 'THEAD' || tag === 'TFOOT' || tag === 'TD' || tag === 'TH' || tag === 'CENTER' || tag === 'FONT' || tag === 'SPAN') {
      const children = walkChildren(el, insideAnchor);
      return hasRenderableContent(children) ? children : [];
    }

    if (tag === 'P' || tag === 'DIV' || tag === 'SECTION' || tag === 'ARTICLE' || tag === 'HEADER' || tag === 'FOOTER') {
      const children = walkChildren(el, insideAnchor);
      if (!hasRenderableContent(children)) return [];
      // Avoid redundant wrapper blocks when single child is already a block/heading/list
      if (
        children.length === 1 &&
        (children[0].type === 'block' ||
          children[0].type === 'heading' ||
          children[0].type === 'list' ||
          children[0].type === 'row' ||
          children[0].type === 'hr')
      ) {
        return children;
      }
      const style = (el.getAttribute('style') || '').toLowerCase();
      const hasVerticalMargin =
        tag === 'P' || /margin(?:-top|-bottom)?\s*:|padding(?:-top|-bottom)?\s*:/.test(style);
      return [{ type: 'block', children, spaced: hasVerticalMargin }];
    }

    const fallback = walkChildren(el, insideAnchor);
    return hasRenderableContent(fallback) ? fallback : [];
  }

  const root = doc.body || doc.documentElement;
  const mainNodes = root ? walkChildren(root, false) : [];
  return { mainNodes, quotedNodes };
}
