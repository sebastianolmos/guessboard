import type { SVGProps } from 'react';

export type IconName =
  | 'alert'
  | 'arrowLeft'
  | 'arrowRight'
  | 'check'
  | 'checkCircle'
  | 'chevronDown'
  | 'clipboard'
  | 'close'
  | 'download'
  | 'ellipsis'
  | 'folder'
  | 'help'
  | 'pencil'
  | 'photo'
  | 'plus'
  | 'printer'
  | 'retry';

interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: IconName;
  size?: 16 | 20;
}

export function Icon({ name, size = 20, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {name === 'alert' ? (
        <>
          <path d="M12 4 3 20h18L12 4Z" />
          <path d="M12 10v4" />
          <path d="M12 17h.01" />
        </>
      ) : null}
      {name === 'arrowLeft' ? (
        <>
          <path d="M19 12H5" />
          <path d="m11 6-6 6 6 6" />
        </>
      ) : null}
      {name === 'arrowRight' ? (
        <>
          <path d="M5 12h14" />
          <path d="m13 6 6 6-6 6" />
        </>
      ) : null}
      {name === 'check' ? <path d="m5 12 4.5 4.5L19 7" /> : null}
      {name === 'checkCircle' ? (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="m8 12 2.5 2.5L16 9" />
        </>
      ) : null}
      {name === 'chevronDown' ? <path d="m6 9 6 6 6-6" /> : null}
      {name === 'clipboard' ? (
        <>
          <rect x="5" y="4" width="14" height="17" rx="3" />
          <path d="M9 4h6v3H9z" />
          <path d="M9 12h6" />
          <path d="M9 16h4" />
        </>
      ) : null}
      {name === 'close' ? (
        <>
          <path d="m6 6 12 12" />
          <path d="m18 6-12 12" />
        </>
      ) : null}
      {name === 'download' ? (
        <>
          <path d="M12 4v11" />
          <path d="m7 11 5 5 5-5" />
          <path d="M5 20h14" />
        </>
      ) : null}
      {name === 'ellipsis' ? (
        <g fill="currentColor" stroke="none">
          <circle cx="5" cy="12" r="1.5" />
          <circle cx="12" cy="12" r="1.5" />
          <circle cx="19" cy="12" r="1.5" />
        </g>
      ) : null}
      {name === 'folder' ? (
        <path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
      ) : null}
      {name === 'help' ? (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M9.5 9a2.5 2.5 0 1 1 4 2c-.9.7-1.5 1.2-1.5 2.5" />
          <path d="M12 17h.01" />
        </>
      ) : null}
      {name === 'pencil' ? (
        <>
          <path d="m4 20 4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10L4 20Z" />
          <path d="m14 7 3 3" />
        </>
      ) : null}
      {name === 'photo' ? (
        <>
          <rect x="3" y="4" width="18" height="16" rx="3" />
          <circle cx="8.5" cy="9.5" r="1.5" />
          <path d="m21 15-5-5-8 8" />
        </>
      ) : null}
      {name === 'plus' ? (
        <>
          <path d="M12 5v14" />
          <path d="M5 12h14" />
        </>
      ) : null}
      {name === 'printer' ? (
        <>
          <path d="M7 9V4h10v5" />
          <rect x="4" y="9" width="16" height="8" rx="2" />
          <path d="M7 14h10v6H7z" />
        </>
      ) : null}
      {name === 'retry' ? (
        <>
          <path d="M20 11a8 8 0 0 0-14.9-3" />
          <path d="M4 5v4h4" />
          <path d="M4 13a8 8 0 0 0 14.9 3" />
          <path d="M20 19v-4h-4" />
        </>
      ) : null}
    </svg>
  );
}
