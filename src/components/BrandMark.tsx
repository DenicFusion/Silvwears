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
  const shadowId = useId();
  const showSantaHat = seasonalTheme === 'christmas' && decorHeaderFooter;

  return (
    <span className="relative inline-flex shrink-0 items-center justify-center">
      <svg
        aria-hidden="true"
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 64 64"
        overflow="visible"
        className={className}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#1B2140" />
            <stop offset="1" stopColor="#3445E8" />
          </linearGradient>
          <filter id={shadowId} x="-30%" y="-30%" width="160%" height="160%">
            <feDropShadow
              dx="0"
              dy="1"
              stdDeviation="1.2"
              floodColor="#0E1428"
              floodOpacity="0.34"
            />
          </filter>
        </defs>
        <rect width="64" height="64" rx="18" fill={`url(#${gradId})`} />
        <path
          d="M25 24V19a7 7 0 0 1 14 0V24"
          fill="none"
          stroke="#E6EAF5"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <path
          d="M14 23H50L53 54H11Z"
          fill="#F4F6FB"
          stroke="#F4F6FB"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <g
          fill="none"
          stroke="#1B2140"
          strokeWidth="3.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M29 33C29 29.500 19 29.500 19 34.500C19 39.500 29 38.500 29 43.500C29 48 19 48 19 44.500" />
          <path d="M32 31L36 47L39.500 36L43 47L47 31" />
        </g>

        {showSantaHat && (
          <g>
            <path
              d="M 26 12.25 C 31.75 5.75, 39.75 3.5, 45.25 5 C 52.5 7, 57 15, 56.25 27.5 C 56 29.75, 55.25 31, 54.25 31.5 L 51 28.5 C 50.25 22.75, 45.75 15.5, 26 12.25 Z"
              fill="#E11D17"
            />
            <path
              d="M 44.5 5.25 C 49 8.75, 51.5 14.75, 52.5 24.25 C 54 19.5, 52.25 10.75, 44.5 5.25 Z"
              fill="#9B0C0A"
              fillOpacity="0.42"
            />
            <path
              d="M 23 14.25 C 24.25 9.75, 42 10.75, 52.75 25.5 C 53.5 26.75, 52 29.25, 50 28.25 C 41 16.75, 28 14.75, 24 16.5 C 22.5 17, 22.5 15.5, 23 14.25 Z"
              fill="#FFFFFF"
              stroke="#D4DCEC"
              strokeWidth="0.5"
              filter={`url(#${shadowId})`}
            />
            <circle
              cx="54.75"
              cy="32.75"
              r="4.75"
              fill="#FFFFFF"
              stroke="#D4DCEC"
              strokeWidth="0.5"
              filter={`url(#${shadowId})`}
            />
          </g>
        )}
      </svg>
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
