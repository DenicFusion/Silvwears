import { ChevronDown, ChevronUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  extractEmailDisplayText,
  splitQuotedReply,
  tokenizeSafeLinks,
} from '../../shared/emailText';

interface SafeEmailBodyProps {
  textBody?: string | null;
  htmlBody?: string | null;
}

function LinkedParagraphs({ content }: { content: string }) {
  const segments = useMemo(() => tokenizeSafeLinks(content), [content]);

  return (
    <div className="min-w-0 whitespace-pre-wrap break-words text-[14px] leading-relaxed text-[#E9E7E2]">
      {segments.map((seg, i) => {
        if (seg.type === 'url' && seg.href) {
          return (
            <a
              key={i}
              href={seg.href}
              target="_blank"
              rel="noopener noreferrer"
              className="break-all font-medium text-[#D8B467] underline decoration-[#D8B467]/50 underline-offset-2 hover:text-[#ECCB83]"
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
              className="break-all font-medium text-[#9DB0FF] underline decoration-[#9DB0FF]/50 underline-offset-2 hover:text-[#B9C7FF]"
            >
              {seg.value}
            </a>
          );
        }
        return <span key={i}>{seg.value}</span>;
      })}
    </div>
  );
}

export function SafeEmailBody({ textBody, htmlBody }: SafeEmailBodyProps) {
  const [showQuoted, setShowQuoted] = useState(false);

  const { main, quoted } = useMemo(() => {
    const clean = extractEmailDisplayText(textBody, htmlBody);
    return splitQuotedReply(clean);
  }, [textBody, htmlBody]);

  return (
    <div className="min-w-0 space-y-3">
      {main ? (
        <LinkedParagraphs content={main} />
      ) : (
        <p className="text-xs italic text-[#8D93A5]">(Empty message body)</p>
      )}

      {quoted && (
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
            <div className="mt-2.5 border-l-2 border-[#353B4C] pl-3 opacity-80">
              <LinkedParagraphs content={quoted} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
