import type { ReactNode } from 'react';
import type { ScreenName } from '../lib/screens';

interface Props {
  current: ScreenName;
  onNavigate: (s: ScreenName) => void;
}

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

const TABS: { name: ScreenName; label: string; icon: ReactNode }[] = [
  { name: 'home', label: 'Accueil', icon: <path d="M3 11 12 4l9 7v9H3z" /> },
  { name: 'trips', label: 'Trajets', icon: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /> },
  {
    name: 'settings',
    label: 'Réglages',
    icon: (
      <>
        <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12" />
        <circle cx="16" cy="6" r="2" />
        <circle cx="10" cy="12" r="2" />
        <circle cx="18" cy="18" r="2" />
      </>
    ),
  },
];

export function TabBar({ current, onNavigate }: Props) {
  return (
    <nav className="tabs" aria-label="Navigation principale">
      {TABS.map((t) => (
        <button
          key={t.name}
          type="button"
          aria-current={t.name === current ? 'page' : undefined}
          onClick={() => onNavigate(t.name)}
        >
          <Icon>{t.icon}</Icon>
          {t.label}
        </button>
      ))}
    </nav>
  );
}
