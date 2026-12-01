import { Moon, Sun } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ThemeMode } from '../lib/useTheme';

interface StoreHeaderProps {
  storeName: string;
  cartCount: number;
  onOpenCart: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  showNavLinks?: boolean;
}

export function StoreHeader({
  storeName,
  cartCount,
  onOpenCart,
  theme,
  onToggleTheme,
  showNavLinks = true,
}: StoreHeaderProps) {
  const parts = storeName.trim().split(/\s+/);
  const firstWord = parts[0] || 'Silv';
  const restWords = parts.slice(1).join(' ') || 'Wears';

  return (
    <header className="sw-header">
      <div className="sw-pill-bar">
        <Link
          to="/"
          className="font-display text-[24px] font-extrabold tracking-[-0.03em] text-inherit no-underline"
        >
          {firstWord}
          <span className="text-[#8D9BFF]">{restWords}</span>
        </Link>

        <nav className="flex items-center gap-4 sm:gap-5" aria-label="Primary">
          {showNavLinks && (
            <>
              <Link
                to="/#shop"
                className="hidden text-[15px] font-medium text-inherit no-underline hover:opacity-80 sm:inline"
              >
                Shop
              </Link>
              <Link
                to="/#about"
                className="hidden text-[15px] font-medium text-inherit no-underline hover:opacity-80 sm:inline"
              >
                About
              </Link>
            </>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={
              theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
            }
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#2E364C] bg-transparent text-[#EEF0F5] transition hover:bg-[#1B2133]"
          >
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>

          <button
            type="button"
            onClick={onOpenCart}
            aria-label={`Open cart, ${cartCount} items`}
            className="cursor-pointer rounded-full border-0 bg-[#EEF0F5] px-4 py-2 text-[14px] font-bold text-[#12151F] transition hover:opacity-90"
          >
            Cart
            <b className="ml-1.5 inline-block min-w-[20px] rounded-full bg-[#8D9BFF] px-1.5 text-center text-[12px] text-[#111522]">
              {cartCount}
            </b>
          </button>
        </nav>
      </div>
    </header>
  );
}
