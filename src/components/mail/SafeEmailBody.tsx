import { ChevronDown, ChevronUp, ExternalLink } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import {
  sanitizeHtmlToSafeEmailNodes,
  type SafeEmailButtonTone,
  type SafeEmailNode,
} from '../../lib/emailHtmlSanitizer';
import {
  extractEmailDisplayText,
  splitQuotedReply,
  tokenizeSafeLinks,
} from '../../shared/emailText';

interface SafeEmailBodyProps {
  textBody?: string | null;
  htmlBody?: string | null;
}

function LinkedTextRun({ content }: { content: string }) {
  const segments = useMemo(() => tokenizeSafeLinks(content), [content]);

  return (
    <>
      {segments.map((seg, i) => {
        if (seg.type === 'url' && seg.href) {
          return (
            <a
              key={i}
              href={seg.href}
              target="_blank"
              rel="noopener noreferrer"
              className="break-words font-medium text-[#D8B467] underline decoration-[#D8B467]/50 underline-offset-2 hover:text-[#ECCB83]"
            >
              {seg.value}
            </a>
          );
        }
        if (seg.type === 'email' && seg.href) {
          return (
            <a
              key={i}
              href={seg.href}
              className="break-words font-medium text-[#9DB0FF] underline decoration-[#9DB0FF]/50 underline-offset-2 hover:text-[#B9C7FF]"
            >
              {seg.value}
            </a>
          );
        }
        return <span key={i}>{seg.value}</span>;
      })}
    </>
  );
}

function LinkedParagraphs({ content }: { content: string }) {
  return (
    <div className="min-w-0 whitespace-pre-wrap break-words text-[14px] leading-relaxed text-[#E9E7E2]">
      <LinkedTextRun content={content} />
    </div>
  );
}

function SafeEmailImage({
  src,
  alt,
  isSmallIcon,
}: {
  src: string;
  alt: string;
  isSmallIcon: boolean;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;

  return (
    <img
      src={src}
      alt={alt || ''}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={
        isSmallIcon
          ? 'inline-block h-6 w-6 shrink-0 rounded object-contain align-middle'
          : 'my-1.5 block max-h-80 max-w-full rounded-lg border border-[#252A38] object-contain'
      }
    />
  );
}

function getButtonClassName(tone?: SafeEmailButtonTone): string {
  if (tone === 'blue') {
    return 'my-2 inline-flex min-h-[40px] max-w-full items-center justify-center gap-2 rounded-lg bg-[#1D6FE8] px-5 py-2.5 text-center text-sm font-bold text-white no-underline shadow-sm transition hover:bg-[#3182F6]';
  }
  if (tone === 'indigo') {
    return 'my-2 inline-flex min-h-[40px] max-w-full items-center justify-center gap-2 rounded-lg bg-[#8D9BFF] px-5 py-2.5 text-center text-sm font-bold text-[#111522] no-underline shadow-sm transition hover:bg-[#A5B1FF]';
  }
  return 'my-2 inline-flex min-h-[40px] max-w-full items-center justify-center gap-2 rounded-lg bg-[#D8B467] px-5 py-2.5 text-center text-sm font-bold text-[#111522] no-underline shadow-sm transition hover:bg-[#E7C67D]';
}

function renderSafeEmailNodes(nodes: SafeEmailNode[], keyPrefix = 'n'): ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`;
    switch (node.type) {
      case 'text':
        return <LinkedTextRun key={key} content={node.value} />;
      case 'br':
        return <br key={key} />;
      case 'hr':
        return <hr key={key} className="my-3 border-0 border-t border-[#252A38]" />;
      case 'strong':
        return (
          <strong key={key} className="font-bold text-[#F4F2ED]">
            {renderSafeEmailNodes(node.children, key)}
          </strong>
        );
      case 'em':
        return (
          <em key={key} className="italic">
            {renderSafeEmailNodes(node.children, key)}
          </em>
        );
      case 'underline':
        return (
          <span key={key} className="underline">
            {renderSafeEmailNodes(node.children, key)}
          </span>
        );
      case 'code':
        return (
          <code
            key={key}
            className="rounded bg-[#181C28] px-1.5 py-0.5 font-mono text-xs break-words text-[#D8B467]"
          >
            {node.value}
          </code>
        );
      case 'heading':
        return (
          <h4
            key={key}
            className="mt-2 mb-1.5 text-[15px] font-bold leading-snug break-words text-[#F4F2ED]"
          >
            {renderSafeEmailNodes(node.children, key)}
          </h4>
        );
      case 'block':
        return (
          <div
            key={key}
            className={`min-w-0 break-words ${node.spaced ? 'my-2' : 'my-1'}`}
          >
            {renderSafeEmailNodes(node.children, key)}
          </div>
        );
      case 'row':
        return (
          <div
            key={key}
            className="my-1.5 flex min-w-0 flex-wrap items-center justify-start gap-x-2.5 gap-y-1"
          >
            {node.cells.map((cell, ci) => (
              <div key={`${key}-c${ci}`} className="min-w-0 break-words">
                {renderSafeEmailNodes(cell, `${key}-c${ci}`)}
              </div>
            ))}
          </div>
        );
      case 'list':
        return node.ordered ? (
          <ol key={key} className="my-2 list-decimal space-y-1 pl-5">
            {node.items.map((item, li) => (
              <li key={`${key}-li${li}`} className="break-words">
                {renderSafeEmailNodes(item, `${key}-li${li}`)}
              </li>
            ))}
          </ol>
        ) : (
          <ul key={key} className="my-2 list-disc space-y-1 pl-5">
            {node.items.map((item, li) => (
              <li key={`${key}-li${li}`} className="break-words">
                {renderSafeEmailNodes(item, `${key}-li${li}`)}
              </li>
            ))}
          </ul>
        );
      case 'blockquote':
        return (
          <blockquote
            key={key}
            className="my-2 border-l-2 border-[#353B4C] pl-3 text-[#C8C5BE] opacity-90"
          >
            {renderSafeEmailNodes(node.children, key)}
          </blockquote>
        );
      case 'link': {
        const isMailto = node.href.toLowerCase().startsWith('mailto:');
        if (node.isButton) {
          return (
            <div key={key} className="my-1.5">
              <a
                href={node.href}
                target={isMailto ? undefined : '_blank'}
                rel={isMailto ? undefined : 'noopener noreferrer'}
                className={getButtonClassName(node.buttonTone)}
              >
                <span>{node.label}</span>
                {!isMailto && <ExternalLink size={14} className="shrink-0 opacity-85" />}
              </a>
            </div>
          );
        }
        return (
          <a
            key={key}
            href={node.href}
            target={isMailto ? undefined : '_blank'}
            rel={isMailto ? undefined : 'noopener noreferrer'}
            className={`break-words font-medium underline underline-offset-2 ${
              isMailto
                ? 'text-[#9DB0FF] decoration-[#9DB0FF]/50 hover:text-[#B9C7FF]'
                : 'text-[#D8B467] decoration-[#D8B467]/50 hover:text-[#ECCB83]'
            }`}
          >
            {renderSafeEmailNodes(node.children, key)}
          </a>
        );
      }
      case 'image':
        return (
          <SafeEmailImage
            key={key}
            src={node.src}
            alt={node.alt}
            isSmallIcon={node.isSmallIcon}
          />
        );
      default:
        return null;
    }
  });
}

export function SafeEmailBody({ textBody, htmlBody }: SafeEmailBodyProps) {
  const [showQuoted, setShowQuoted] = useState(false);

  const htmlParsed = useMemo(() => {
    if (!htmlBody || !htmlBody.trim()) return null;
    return sanitizeHtmlToSafeEmailNodes(htmlBody);
  }, [htmlBody]);

  const plainParsed = useMemo(() => {
    const clean = extractEmailDisplayText(textBody, htmlBody);
    return splitQuotedReply(clean);
  }, [textBody, htmlBody]);

  const hasRichHtml = Boolean(htmlParsed && htmlParsed.mainNodes.length > 0);
  const hasRichQuote = Boolean(htmlParsed && htmlParsed.quotedNodes.length > 0);
  const showQuoteToggle = hasRichHtml ? hasRichQuote : Boolean(plainParsed.quoted);

  return (
    <div className="min-w-0 space-y-3">
      {hasRichHtml ? (
        <div className="min-w-0 break-words text-[14px] leading-relaxed text-[#E9E7E2]">
          {renderSafeEmailNodes(htmlParsed!.mainNodes, 'html')}
        </div>
      ) : plainParsed.main ? (
        <LinkedParagraphs content={plainParsed.main} />
      ) : (
        <p className="text-xs italic text-[#8D93A5]">(Empty message body)</p>
      )}

      {showQuoteToggle && (
        <div className="pt-1">
          <button
            type="button"
            onClick={() => setShowQuoted((prev) => !prev)}
            className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-[#2B2F3C] bg-[#161922] px-2.5 py-1 text-xs font-semibold text-[#A3ABBE] hover:border-[#D8B467]/50 hover:text-[#F4F2ED]"
          >
            {showQuoted ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            <span>{showQuoted ? 'Hide quoted reply' : 'Show quoted message'}</span>
          </button>

          {showQuoted && (
            <div className="mt-2.5 border-l-2 border-[#353B4C] pl-3 text-[13px] leading-relaxed text-[#C8C5BE] opacity-85">
              {hasRichHtml && hasRichQuote ? (
                renderSafeEmailNodes(htmlParsed!.quotedNodes, 'qhtml')
              ) : (
                <LinkedParagraphs content={plainParsed.quoted} />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
