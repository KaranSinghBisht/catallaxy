import type { ReactNode } from "react";

/** Small line icons for the panels, drawn on a 24-unit grid in the current text colour. */

const PATHS = {
  play: <path d="M7 4.8v14.4a.8.8 0 0 0 1.2.7l11.3-7.2a.8.8 0 0 0 0-1.4L8.2 4.1A.8.8 0 0 0 7 4.8z" fill="currentColor" stroke="none" />,
  pause: <path d="M7 4.5h3.2v15H7zM13.8 4.5H17v15h-3.2z" fill="currentColor" stroke="none" />,
  previous: (
    <>
      <path d="M18 6.4v11.2a.7.7 0 0 1-1.1.6L9.4 12.6a.7.7 0 0 1 0-1.2l7.5-5.6a.7.7 0 0 1 1.1.6z" fill="currentColor" stroke="none" />
      <path d="M6.5 6v12" />
    </>
  ),
  next: (
    <>
      <path d="M6 6.4v11.2a.7.7 0 0 0 1.1.6l7.5-5.6a.7.7 0 0 0 0-1.2L7.1 5.8A.7.7 0 0 0 6 6.4z" fill="currentColor" stroke="none" />
      <path d="M17.5 6v12" />
    </>
  ),
  chevronDown: <path d="m6 9 6 6 6-6" />,
  chevronUp: <path d="m6 15 6-6 6 6" />,
  expand: <path d="M14 4h6v6M10 20H4v-6M20 4l-6.5 6.5M4 20l6.5-6.5" />,
  close: <path d="M18 6 6 18M6 6l12 12" />,
  external: <path d="M14 4h6v6M20 4l-8.5 8.5M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  cross: <path d="M17 7 7 17M7 7l10 10" />,
  gavel: <path d="m13.5 4.5 6 6M10.5 7.5l6 6M12 6l-3 3 6 6 3-3M12 12l-8 8" />,
  coin: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7.5v9M9.5 9.8h3.6a1.6 1.6 0 0 1 0 3.2h-2.2a1.6 1.6 0 0 0 0 3.2h3.6" />
    </>
  ),
  sprout: <path d="M12 21v-8M12 13c0-4.4 3-7.5 7.5-7.5 0 4.4-3 7.5-7.5 7.5zM12 15.5c0-3.6-2.5-6-6-6 0 3.6 2.5 6 6 6z" />,
  box: <path d="M4 9h16v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM3 5h18v4H3zM10 13h4" />,
  thought: (
    <>
      <circle cx="7" cy="12" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="17" cy="12" r="1.3" fill="currentColor" stroke="none" />
    </>
  ),
  pen: <path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17v3zM14.5 7.5l3 3" />,
  bolt: <path d="M13 3 5 13.5h6L10 21l8-10.5h-6z" />,
  paddle: <path d="M9 3.5h6a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2zM12 12.5V21" />,
  stamp: <path d="M12 3a3 3 0 0 0-3 3c0 2 1.5 3 1.5 5H8a3 3 0 0 0-3 3v2h14v-2a3 3 0 0 0-3-3h-2.5c0-2 1.5-3 1.5-5a3 3 0 0 0-3-3zM5 20h14" />,
  house: <path d="M3.5 11 12 4l8.5 7M6 9.5V20h12V9.5M10 20v-5h4v5" />,
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.8" />
    </>
  ),
  eyeOff: <path d="M3 3l18 18M10.6 5.6A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-3 3.8M6.7 6.7C4 8.4 2.5 12 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4.4-1.2M10 10a2.8 2.8 0 0 0 4 4" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5M12 7.8v.1" />
    </>
  ),
  chart: <path d="M3.5 20.5h17M5.5 16l4-5 3.5 3 6-8" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 16, label }: { readonly name: IconName; readonly size?: number; readonly label?: string }) {
  return (
    <svg
      className="hud-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={label === undefined ? undefined : "img"}
      aria-hidden={label === undefined ? true : undefined}
      aria-label={label}
    >
      {PATHS[name]}
    </svg>
  );
}
