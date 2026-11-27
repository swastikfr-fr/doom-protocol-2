/** Small inline icon set (24px grid, 1.75 stroke). No icon dependency needed. */

const base = {
  width: 20,
  height: 20,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
  focusable: false,
};

const make = (children) =>
  function Icon({ size = 20, ...rest }) {
    return (
      <svg {...base} width={size} height={size} {...rest}>
        {children}
      </svg>
    );
  };

export const IconSend = make(<path d="M4 12 20 4l-4 16-4.5-6.5L4 12Zm7.5 1.5L20 4" />);
export const IconStop = make(<rect x="6" y="6" width="12" height="12" rx="1" fill="currentColor" stroke="none" />);
export const IconCopy = make(
  <>
    <rect x="9" y="9" width="11" height="11" rx="1.5" />
    <path d="M5 15V5.5A1.5 1.5 0 0 1 6.5 4H15" />
  </>,
);
export const IconCheck = make(<path d="m5 12.5 4.5 4.5L19 7.5" />);
export const IconRetry = make(
  <>
    <path d="M20 12a8 8 0 1 1-2.6-5.9" />
    <path d="M20 4v4.5h-4.5" />
  </>,
);
export const IconPlus = make(<path d="M12 5v14M5 12h14" />);
export const IconTrash = make(
  <>
    <path d="M4 7h16M9 7V4.5h6V7" />
    <path d="m6.5 7 .8 12.5h9.4L17.5 7" />
  </>,
);
export const IconClear = make(
  <>
    <path d="M4 20h16" />
    <path d="m6 15 8.5-9.5a2 2 0 0 1 2.8-.1l1.3 1.3a2 2 0 0 1 0 2.8L11 17.5H7.5L6 15Z" />
  </>,
);
export const IconMenu = make(<path d="M4 7h16M4 12h16M4 17h16" />);
export const IconClose = make(<path d="M6 6l12 12M18 6 6 18" />);
export const IconVolume = make(
  <>
    <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4v-5Z" />
    <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
  </>,
);
export const IconVolumeOff = make(
  <>
    <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4v-5Z" />
    <path d="m16 9.5 5 5M21 9.5l-5 5" />
  </>,
);
export const IconReplay = make(
  <>
    <path d="M5 4v16l13-8L5 4Z" />
  </>,
);
export const IconArrowDown = make(<path d="M12 5v14M6 13l6 6 6-6" />);
