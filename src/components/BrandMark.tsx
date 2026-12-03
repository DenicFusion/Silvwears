import { useId, type ReactNode } from 'react';
import {
  safeHttpUrl,
  sanitizeDigits,
  type SeasonalThemeId,
  type SocialLinks,
} from '../shared/types';

export function BrandMark({
  className,
  seasonalTheme = 'off',
  decorHeaderFooter = false,
}: {
  className?: string;
  seasonalTheme?: SeasonalThemeId;
  decorHeaderFooter?: boolean;
}) {
  const gradId = useId();
  const showSantaHat = seasonalTheme === 'christmas' && decorHeaderFooter;

  return (
    <span className="relative inline-flex shrink-0 items-center justify-center">
      <svg
        aria-hidden="true"
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 64 64"
        className={className}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#F7F8FB" />
            <stop offset="1" stopColor="#9AA2B4" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="20" fill="#232A3D" />
        <g
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
          transform="translate(-2 0)"
        >
          <path d="M29 22C28 14 14 14 14 23C14 31 28 28 28 37C28 46 13 46 12 38" />
          <path d="M34 20L40 44L46 28L52 44L58 20" />
        </g>
      </svg>

      {showSantaHat && (
        <svg
          aria-hidden="true"
          viewBox="0 0 36 28"
          className="pointer-events-none absolute -top-2.5 -right-2 h-[18px] w-[22px] rotate-[14deg]"
        >
          <path d="M6 19 C9 7, 22 2, 30 9 C26 11, 25 16, 26 19 Z" fill="#D63830" />
          <rect x="4" y="17" width="24" height="6" rx="3" fill="#FFFFFF" />
          <circle cx="30" cy="9.5" r="3.4" fill="#FFFFFF" />
        </svg>
      )}
    </span>
  );
}

export function WhatsAppIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 20l1.3-4.2A8 8 0 1 1 8.2 18.8z" />
      <path d="M9 9c0 3 3 6 6 6l1-2-2-1-1 1c-1-.5-2-1.5-2.5-2.5l1-1-1-2z" />
    </svg>
  );
}

interface SocialIconsRowProps {
  whatsappNumber?: string;
  social?: SocialLinks;
}

const NETWORK_META: Array<{
  key: keyof SocialLinks;
  label: string;
  paths: ReactNode;
}> = [
  {
    key: 'facebook',
    label: 'Facebook',
    paths: <path d="M14 8h3V4h-3a4 4 0 0 0-4 4v3H7v4h3v6h4v-6h3l1-4h-4V8.5" />,
  },
  {
    key: 'instagram',
    label: 'Instagram',
    paths: (
      <>
        <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17" cy="7" r=".8" />
      </>
    ),
  },
  {
    key: 'tiktok',
    label: 'TikTok',
    paths: (
      <>
        <path d="M14 4v10a3 3 0 1 1-3-3" />
        <path d="M14 4c0 3 2 5 5 5" />
      </>
    ),
  },
  {
    key: 'x',
    label: 'X',
    paths: (
      <>
        <path d="M4 4h4l12 16h-4z" />
        <path d="M4 20l7-7M20 4l-6 6" />
      </>
    ),
  },
];

export function SocialIconsRow({ whatsappNumber, social }: SocialIconsRowProps) {
  const waDigits = sanitizeDigits(whatsappNumber || '');
  const waHref = `https://wa.me/${waDigits}`;

  const activeSocials = NETWORK_META.map((net) => {
    const cleanUrl = safeHttpUrl(social?.[net.key]);
    return cleanUrl ? { ...net, href: cleanUrl } : null;
  }).filter((item): item is (typeof NETWORK_META)[number] & { href: string } => item !== null);

  return (
    <div className="sw-msoc">
      <a
        href={waHref}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="WhatsApp"
      >
        <WhatsAppIcon size={20} />
      </a>
      {activeSocials.map((item) => (
        <a
          key={item.key}
          href={item.href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={item.label}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {item.paths}
          </svg>
        </a>
      ))}
    </div>
  );
}
