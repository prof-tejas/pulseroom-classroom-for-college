'use client';

import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/components/ThemeProvider';

export function ThemeToggle({ className = '' }: { className?: string }) {
  const { theme, toggleTheme } = useTheme();

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      title={theme === 'dark' ? 'Switch to Warm Cream Light Mode' : 'Switch to Midnight Navy Dark Mode'}
      className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-white transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-[#F59E0B] ${className}`}
    >
      {theme === 'dark' ? (
        <Sun className="h-4 w-4 text-[#FACC15]" />
      ) : (
        <Moon className="h-4 w-4 text-slate-100" />
      )}
    </button>
  );
}
