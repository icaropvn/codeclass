import type { ReactNode } from 'react';

const icons = {
  copy: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 4H6a2 2 0 0 0-2 2v10" />
    </>
  ),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="m15 15 5 5" />
    </>
  ),
  home: <path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2h-4v-7H9v7H5a2 2 0 0 1-2-2z" />,
  book: (
    <path d="M12 6c-2-2-5-2-9-2v15c4 0 7 0 9 2 2-2 5-2 9-2V4c-4 0-7 0-9 2v15" />
  ),
  star: (
    <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z" />
  ),
  'graduation-cap': (
    <path d="m2 9 10-5 10 5-10 5zm4 2v5c3.5 3 8.5 3 12 0v-5m4-2v6" />
  ),
  'shield-check': (
    <path d="m12 3 8 3v5c0 5-3 8-8 10-5-2-8-5-8-10V6zm-3 9 2 2 4-4" />
  ),
  // code-xml and list-checks: Lucide, ISC license (see THIRD_PARTY_NOTICES.md).
  code: (
    <>
      <path d="m18 16 4-4-4-4" />
      <path d="m6 8-4 4 4 4" />
      <path d="m14.5 4-5 16" />
    </>
  ),
  choices: (
    <>
      <path d="m3 17 2 2 4-4" />
      <path d="m3 7 2 2 4-4" />
      <path d="M13 6h8" />
      <path d="M13 12h8" />
      <path d="M13 18h8" />
    </>
  ),
  group: (
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-4m-3-12a4 4 0 0 1 0 8" />
      <circle cx="9" cy="7" r="4" />
    </>
  ),
  medal: (
    <>
      <circle cx="12" cy="8" r="6" />
      <path d="m8 13-2 9 6-3 6 3-2-9" />
    </>
  ),
  chart: <path d="M3 13h4v8H3zm7-10h4v18h-4zm7 6h4v12h-4z" />,
  user: (
    <>
      <circle cx="12" cy="7" r="4" />
      <path d="M4 21v-2c0-3 3-5 8-5s8 2 8 5v2z" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="m10 3-.7 2.2-2 .9-2.2-1-2 3.4L5 10v2.8L3.1 14l2 3.5 2.2-1 2 .9L10 20h4l.7-2.6 2-.9 2.2 1 2-3.5-1.9-1.2V10l1.9-1.5-2-3.4-2.2 1-2-.9L14 3z" />
    </>
  ),
  check: <path d="m5 12 4 4L19 6" />,
  lock: (
    <>
      <rect x="5" y="10" width="14" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3" />
    </>
  ),
  flame: (
    <path d="M12 22c-4 0-7-3-7-7 0-2.5 1.2-4.8 3-6 .2 1.5 1 2.5 2 3 2-3 2.5-6 2-10 4 3 7 8 7 13 0 4-3 7-7 7z" />
  ),
  bolt: <path d="m13 2-9 12h7l-1 8 10-12h-7z" />,
  edit: <path d="m15 5 4 4M4 20l4-.8L20 7a2.8 2.8 0 0 0-4-4L4 15l0 5z" />,
} satisfies Record<string, ReactNode>;

export function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {icons[name]}
    </svg>
  );
}
