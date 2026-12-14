// Server-side HTML sanitization, slug normalization, and image magic-byte validation.
// Runs in both Cloudflare Workers/Pages Functions and Node.js 22+.

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeXml(str) {
  return escapeHtml(str);
}

/**
 * Generates a clean, URL-safe slug (supports ASCII letters/digits, hyphens, and Korean Hangul).
 */
export function normalizeSlug(raw, fallbackPrefix = 'post') {
  const input = String(raw ?? '').trim().toLowerCase();
  let slug = input
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  if (!slug) {
    slug = `${fallbackPrefix}-${Date.now().toString(36)}`;
  }
  return slug.slice(0, 120);
}

/**
 * Validates that a URL is safe for href or img src.
 * Allows relative paths starting with '/', 'https://', 'http://', and 'mailto:' (for href only).
 */
export function sanitizeUrl(rawUrl, { allowMailto = false } = {}) {
  const trimmed = String(rawUrl ?? '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    const proto = parsed.protocol.toLowerCase();
    if (proto === 'https:' || proto === 'http:') {
      return parsed.href;
    }
    if (allowMailto && proto === 'mailto:') {
      return parsed.href;
    }
  } catch (_) {
    return '';
  }
  return '';
}

const ALLOWED_TAGS = new Set([
  'p', 'br', 'h2', 'h3', 'h4',
  'strong', 'b', 'em', 'i', 'u', 's',
  'blockquote', 'ul', 'ol', 'li', 'hr',
  'a', 'figure', 'img', 'figcaption',
  'pre', 'code', 'span', 'div'
]);

const VOID_TAGS = new Set(['br', 'hr', 'img']);
const SAFE_CLASS_RE = /^(post-figure|fs-(?:xs|sm|md|lg|xl|2xl)|indent-[1-4])$/;

function filterSafeClasses(rawClass, requiredClasses = []) {
  const tokens = new Set(requiredClasses);
  if (rawClass) {
    for (const cls of String(rawClass).trim().split(/\s+/)) {
      if (SAFE_CLASS_RE.test(cls)) tokens.add(cls);
    }
  }
  return Array.from(tokens).join(' ');
}

/**
 * Strict server-side HTML sanitizer for rich-text blog posts.
 * Strips dangerous tags (script, style, iframe, svg, form, object, embed),
 * strips all inline event handlers and style attributes, and validates URLs.
 */
export function sanitizeRichHtml(dirtyHtml) {
  if (!dirtyHtml) return '';
  let html = String(dirtyHtml);

  // Remove dangerous elements along with their inner content
  html = html.replace(
    /<\s*(script|style|iframe|object|embed|svg|math|form|input|button|textarea|select|meta|link|base)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
    ''
  );
  // Remove unclosed dangerous tags & HTML comments
  html = html.replace(
    /<\s*(script|style|iframe|object|embed|svg|math|form|input|button|textarea|select|meta|link|base)\b[^>]*\/?>/gi,
    ''
  );
  html = html.replace(/<!--[\s\S]*?-->/g, '');

  // Tokenize tags and rebuild with strict whitelist
  const tagRegex = /<\/?([a-zA-Z0-9]+)(\s[^<>]*)?\/?>/g;
  const output = [];
  let lastIndex = 0;
  let match;

  while ((match = tagRegex.exec(html)) !== null) {
    if (match.index > lastIndex) {
      output.push(html.slice(lastIndex, match.index));
    }
    lastIndex = tagRegex.lastIndex;

    const fullTag = match[0];
    const isClosing = fullTag.startsWith('</');
    let tagName = match[1].toLowerCase();
    const rawAttrs = match[2] || '';

    // Normalize h1 inside body to h2 so page keeps single H1
    if (tagName === 'h1') tagName = 'h2';

    if (!ALLOWED_TAGS.has(tagName)) {
      continue;
    }

    if (isClosing) {
      if (!VOID_TAGS.has(tagName)) {
        output.push(`</${tagName}>`);
      }
      continue;
    }

    // Parse whitelisted attributes per tag
    const attrs = extractAttributes(rawAttrs);
    const safeAttrs = [];

    if (tagName === 'a') {
      const safeHref = sanitizeUrl(attrs.href, { allowMailto: true });
      if (safeHref) {
        safeAttrs.push(`href="${escapeHtml(safeHref)}"`);
        if (safeHref.startsWith('http://') || safeHref.startsWith('https://')) {
          safeAttrs.push('target="_blank"');
          safeAttrs.push('rel="noopener noreferrer"');
        }
      }
    } else if (tagName === 'img') {
      const safeSrc = sanitizeUrl(attrs.src, { allowMailto: false });
      if (!safeSrc) {
        continue; // Drop invalid/unsafe image tags
      }
      safeAttrs.push(`src="${escapeHtml(safeSrc)}"`);
      safeAttrs.push(`alt="${escapeHtml(attrs.alt || '')}"`);
      safeAttrs.push('loading="lazy"');
    } else if (tagName === 'figure') {
      const cls = filterSafeClasses(attrs.class, ['post-figure']);
      safeAttrs.push(`class="${cls}"`);
    } else if (attrs.class) {
      const cls = filterSafeClasses(attrs.class);
      if (cls) {
        safeAttrs.push(`class="${cls}"`);
      }
    }

    const attrStr = safeAttrs.length ? ' ' + safeAttrs.join(' ') : '';
    output.push(VOID_TAGS.has(tagName) ? `<${tagName}${attrStr} />` : `<${tagName}${attrStr}>`);
  }

  if (lastIndex < html.length) {
    output.push(html.slice(lastIndex));
  }

  return output.join('').trim();
}

function extractAttributes(rawAttrs) {
  const result = {};
  if (!rawAttrs) return result;
  const attrRegex = /([a-zA-Z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let m;
  while ((m = attrRegex.exec(rawAttrs)) !== null) {
    const key = m[1].toLowerCase();
    const val = m[2] ?? m[3] ?? m[4] ?? '';
    result[key] = decodeBasicEntities(val);
  }
  return result;
}

function decodeBasicEntities(str) {
  return String(str)
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

export function stripHtmlToText(html) {
  return decodeBasicEntities(
    String(html ?? '')
      .replace(/<\/(p|h2|h3|h4|li|blockquote|div|figcaption)>/gi, ' ')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/\s+/g, ' ')
    .trim();
}

export function estimateReadingMinutes(html) {
  const plain = stripHtmlToText(html);
  if (!plain) return 1;
  // Korean reading speed ~450 chars/min
  return Math.max(1, Math.round(plain.length / 450));
}

/**
 * Verifies actual image magic bytes to prevent spoofed file uploads (e.g. HTML/SVG disguised as PNG).
 */
export function detectImageMimeFromBytes(bytes) {
  if (!bytes || bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  // GIF87a or GIF89a
  if (
    bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61
  ) {
    return 'image/gif';
  }
  // WEBP: RIFF....WEBP
  if (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

export function uint8ToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function base64ToUint8(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
