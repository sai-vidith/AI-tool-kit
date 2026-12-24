// Line icons (24px grid, 1.75 stroke) and the product logo. No emoji anywhere in the UI.
const base = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };

export const WebsiteIcon = p => (
  <svg {...base} {...p}><rect x="3" y="4" width="18" height="16" rx="2.5" /><path d="M3 9h18M7 13h6M7 16h4" /><circle cx="6" cy="6.5" r=".6" fill="currentColor" /></svg>
);
export const ImageIcon = p => (
  <svg {...base} {...p}><rect x="3" y="4" width="18" height="16" rx="2.5" /><circle cx="9" cy="10" r="1.8" /><path d="m21 16-5-5-8 9" /></svg>
);
export const MarketingIcon = p => (
  <svg {...base} {...p}><path d="M4 10v4a1 1 0 0 0 1 1h2l6 4V5L7 9H5a1 1 0 0 0-1 1Z" /><path d="M17 9.5a3.5 3.5 0 0 1 0 5M19.5 7a7 7 0 0 1 0 10" /></svg>
);
export const AnalyticsIcon = p => (
  <svg {...base} {...p}><path d="M4 20V4M4 20h16" /><path d="M8 16v-4M12 16V8M16 16v-6" /></svg>
);
export const CheckIcon = p => (
  <svg {...base} width={14} height={14} strokeWidth={2.4} {...p}><path d="m5 12 4.5 4.5L19 7" /></svg>
);
export const ExternalIcon = p => (
  <svg {...base} width={14} height={14} {...p}><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>
);
export const BackIcon = p => (
  <svg {...base} width={14} height={14} {...p}><path d="M15 18 9 12l6-6" /></svg>
);

export const IdeaIcon = p => (
  <svg {...base} {...p}><path d="M9 18h6M10 21h4" /><path d="M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V16h5.2v-.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3Z" /></svg>
);
export const ChatIcon = p => (
  <svg {...base} {...p}><path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.2A8 8 0 1 1 20 12Z" /><path d="M8.5 12h.01M12 12h.01M15.5 12h.01" strokeWidth={2.4} /></svg>
);
export const MetricsIcon = p => (
  <svg {...base} {...p}><path d="M3 12h4l3 7 4-14 3 7h4" /></svg>
);
export const PlusIcon = p => (
  <svg {...base} width={16} height={16} {...p}><path d="M12 5v14M5 12h14" /></svg>
);
export const LogoutIcon = p => (
  <svg {...base} width={16} height={16} {...p}><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 8l-4 4 4 4M6 12h10" /></svg>
);

export const STAGE_ICONS = {
  'website-generation': WebsiteIcon,
  'image-generation': ImageIcon,
  'marketing-optimization': MarketingIcon,
  'analytics-setup': AnalyticsIcon
};

// Logo: four agent nodes around one shared context (the orchestrator), on the brand gradient.
export function LogoMark({ size = 30 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id="aitk-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#d0461d" /><stop offset="1" stopColor="#ff8a4c" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill="url(#aitk-g)" />
      <g stroke="#fff" strokeWidth="1.6" strokeLinecap="round" opacity=".9">
        <path d="M16 16 9.5 9.5M16 16l6.5-6.5M16 16l-6.5 6.5M16 16l6.5 6.5" />
      </g>
      <g fill="#fff">
        <circle cx="9.5" cy="9.5" r="2.4" /><circle cx="22.5" cy="9.5" r="2.4" />
        <circle cx="9.5" cy="22.5" r="2.4" /><circle cx="22.5" cy="22.5" r="2.4" />
      </g>
      <circle cx="16" cy="16" r="3.6" fill="#fff" />
      <circle cx="16" cy="16" r="1.6" fill="url(#aitk-g)" />
    </svg>
  );
}
export const UserIcon = p => (
  <svg {...base} {...p}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>
);
