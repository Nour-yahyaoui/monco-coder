'use client';

import { useEffect, useState } from 'react';

type Theme = 'light' | 'dark';

export default function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>('light');

  useEffect(() => {
    const current = (document.documentElement.dataset.theme as Theme) || 'light';
    setTheme(current);
  }, []);

  const toggle = () => {
    const next: Theme = theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    window.localStorage.setItem('monco-coder.theme', next);
    setTheme(next);
    window.dispatchEvent(new Event('monco-theme'));
  };

  return (
    <button
      type="button"
      className="btn btn-ghost btn-sm"
      onClick={toggle}
      aria-label={theme === 'light' ? 'Passer en thème sombre' : 'Passer en thème clair'}
      title={theme === 'light' ? 'Thème sombre' : 'Thème clair'}
    >
      <span aria-hidden="true">{theme === 'light' ? '◐' : '◑'}</span>
    </button>
  );
}
