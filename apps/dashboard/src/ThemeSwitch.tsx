import { Moon, Sun } from 'lucide-react';
import { useEffect, type ChangeEvent } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { create } from 'zustand';
import { en } from './en';
import { cn } from './lib/utils';

const themeSchema = z.enum(['light', 'dark']);
type Theme = z.infer<typeof themeSchema>;
const storageKey = 'livestream-kit.theme';

function initialTheme(): Theme {
  if (typeof window === 'undefined') return 'light';
  try {
    const stored = themeSchema.safeParse(localStorage.getItem(storageKey));
    if (stored.success) return stored.data;
  } catch {
    // Storage can be blocked by the browser.
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

const useTheme = create<{ theme: Theme; setTheme: (theme: Theme) => void }>((set) => ({
  theme: initialTheme(),
  setTheme: (theme) => set({ theme }),
}));

export function ThemeSwitch() {
  const { theme, setTheme } = useTheme();
  const { register } = useForm<{ theme: Theme }>({ defaultValues: { theme } });
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  function onChange(event: ChangeEvent<HTMLInputElement>) {
    const value = themeSchema.parse(event.target.value);
    setTheme(value);
    try {
      localStorage.setItem(storageKey, value);
    } catch {
      // Keep the in-memory selection when storage is blocked.
    }
  }

  return (
    <fieldset aria-label={en.theme} className="flex gap-0.5 rounded-full border bg-muted p-1">
      {themeSchema.options.map((value) => {
        const Icon = value === 'light' ? Sun : Moon;
        return (
          <label
            key={value}
            title={en[value]}
            className={cn(
              'grid size-8 cursor-pointer place-items-center rounded-full text-muted-foreground transition hover:text-foreground has-focus-visible:outline-2 has-focus-visible:outline-ring',
              value === theme && 'bg-card text-primary shadow-sm ring-1 ring-black/5',
            )}
          >
            <input
              className="sr-only"
              type="radio"
              value={value}
              aria-label={en[value]}
              {...register('theme', { onChange })}
            />
            <Icon size={17} aria-hidden="true" />
          </label>
        );
      })}
    </fieldset>
  );
}
