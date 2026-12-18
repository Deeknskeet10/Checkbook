/**
 * Checkbook design system — shared tokens, theme, icons and components.
 * Source of truth: Checkbook/Design Documentation.md (+ Design/checkbook-design-system.html).
 * Keep this file identical across PCF controls until a shared package exists.
 * (TurnInBuilder / SwapBuilder copy: SaveIcon also takes an optional `color`; the default is unchanged.
 *  SwapBuilder adds Fund / SAG / PG chip hues, taken from the approved hues in order,
 *  CB.addText, and the §5 button classes: bordered, coloredHover, solid, minorAction; redTone also reddens stroke icons.
 *  Also CollapsiblePanel, moneyShort, MoneyCard (§3 abbreviated money) and ErrorBar, which no other control has yet.)
 */
import * as React from "react";
import {
  webLightTheme,
  Theme,
  makeStyles,
  mergeClasses,
  shorthands,
  tokens,
  Input,
  Popover,
  PopoverTrigger,
  PopoverSurface,
  Tooltip,
  Spinner,
  Button,
  Textarea,
  Dialog,
  DialogSurface,
  DialogBody,
  DialogTitle,
  DialogContent,
  DialogActions,
} from "@fluentui/react-components";

// ─── Tokens (Design Documentation.md §2) ────────────────────────────────────

export const CB = {
  brand: "#046ce4",
  brandHover: "#035fc9",
  brandPressed: "#0350a9",
  /** Brand alternative (aquamarine): Receiving-side titles. */
  brandAlt: "#06ae66",

  rowHover: "#fbfbfb",
  rowSelected: "#f5f9ff",
  rowLine: "#f0f0f0",
  tableHead: "#f7f7f7",
  sortIdle: "#8a8a8a",

  inputFill: "#f7f7f7",
  inputHover: "#b2c3f4",
  adornment: "#5c5875",
  focusRing: "rgba(4, 108, 228, .18)",
  error: "#d13438",
  errorRing: "rgba(209, 52, 56, .15)",
  /** Error bar (ErrorBar): pale red fill; text 5.9:1 on it. */
  errorBarBg: "#fdf3f4",
  errorBarText: "#b91c1c",

  controlLine: "#d9d9d9",
  controlHoverBg: "#f1f6ff",

  add: "#16ca92",
  /** Add green dark enough for a label and border (5.3:1 on white). */
  addText: "#0f7a58",
  danger: "#9f151e",
  iconNeutral: "#727272",
  iconSubtle: "#989898",
  link: "#5b9bd5",
  linkHover: "#2e5f8a",

  /** Brand tag label (TagLabel): brand-blue tint; text is brandPressed for AA contrast. */
  labelBg: "#e8f2ff",
  labelBgHover: "#d3e6ff",

  chipLine: "#d1d5db",
  chipLabel: "#4b5563",
  chipValue: "#111827",
  chipMoreLine: "#6b7280",
  chipMoreText: "#374151",
  badgeSaved: "#15803d",
  badgeError: "#b91c1c",
} as const;

/** webLightTheme with the softer Checkbook brand blue (§2 "Brand theme"). */
export const checkbookTheme: Theme = {
  ...webLightTheme,
  colorBrandBackground: CB.brand,
  colorBrandBackgroundHover: CB.brandHover,
  colorBrandBackgroundPressed: CB.brandPressed,
  colorBrandBackgroundSelected: CB.brandHover,
  colorBrandForeground1: CB.brand,
  colorBrandForeground2: CB.brandHover,
  colorBrandForegroundLink: CB.brand,
  colorBrandForegroundLinkHover: CB.brandHover,
  colorBrandForegroundLinkPressed: CB.brandPressed,
  colorBrandStroke1: CB.brand,
  colorBrandBackground2: "#e8f2ff",
  colorBrandBackground2Pressed: "#b3d4ff",
  colorCompoundBrandBackground: CB.brand,
  colorCompoundBrandBackgroundHover: CB.brandHover,
  colorCompoundBrandBackgroundPressed: CB.brandPressed,
  colorCompoundBrandStroke: CB.brand,
  colorCompoundBrandStrokeHover: CB.brandHover,
  colorCompoundBrandStrokePressed: CB.brandPressed,
  colorCompoundBrandForeground1: CB.brand,
  colorCompoundBrandForeground1Hover: CB.brandHover,
  colorCompoundBrandForeground1Pressed: CB.brandPressed,
};

// ─── Icons (§10; 640 grid, aria-hidden) ─────────────────────────────────────

const Svg: React.FC<{ size?: number; children: React.ReactNode }> = ({ size = 20, children }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640" width={size} height={size} aria-hidden="true">
    {children}
  </svg>
);

/* Font Awesome Free 7 — https://fontawesome.com/license/free (CC BY 4.0) */
export const AddIcon: React.FC<{ size?: number }> = ({ size }) => (
  <Svg size={size}>
    <path
      fill={CB.add}
      d="M352 128C352 110.3 337.7 96 320 96C302.3 96 288 110.3 288 128L288 288L128 288C110.3 288 96 302.3 96 320C96 337.7 110.3 352 128 352L288 352L288 512C288 529.7 302.3 544 320 544C337.7 544 352 529.7 352 512L352 352L512 352C529.7 352 544 337.7 544 320C544 302.3 529.7 288 512 288L352 288L352 128z"
    />
  </Svg>
);

export const DeleteIcon: React.FC<{ size?: number }> = ({ size }) => (
  <Svg size={size}>
    <path
      fill={CB.danger}
      d="M232.7 69.9C237.1 56.8 249.3 48 263.1 48L377 48C390.8 48 403 56.8 407.4 69.9L416 96L512 96C529.7 96 544 110.3 544 128C544 145.7 529.7 160 512 160L128 160C110.3 160 96 145.7 96 128C96 110.3 110.3 96 128 96L224 96L232.7 69.9zM128 208L512 208L512 512C512 547.3 483.3 576 448 576L192 576C156.7 576 128 547.3 128 512L128 208zM216 272C202.7 272 192 282.7 192 296L192 488C192 501.3 202.7 512 216 512C229.3 512 240 501.3 240 488L240 296C240 282.7 229.3 272 216 272zM320 272C306.7 272 296 282.7 296 296L296 488C296 501.3 306.7 512 320 512C333.3 512 344 501.3 344 488L344 296C344 282.7 333.3 272 320 272zM424 272C410.7 272 400 282.7 400 296L400 488C400 501.3 410.7 512 424 512C437.3 512 448 501.3 448 488L448 296C448 282.7 437.3 272 424 272z"
    />
  </Svg>
);

export const RefreshIcon: React.FC<{ size?: number }> = ({ size = 18 }) => (
  <Svg size={size}>
    <path
      fill={CB.iconNeutral}
      d="M320 128C263.2 128 212.1 152.7 176.9 192L224 192C241.7 192 256 206.3 256 224C256 241.7 241.7 256 224 256L96 256C78.3 256 64 241.7 64 224L64 96C64 78.3 78.3 64 96 64C113.7 64 128 78.3 128 96L128 150.7C174.9 97.6 243.5 64 320 64C461.4 64 576 178.6 576 320C576 461.4 461.4 576 320 576C233 576 156.1 532.6 109.9 466.3C99.8 451.8 103.3 431.9 117.8 421.7C132.3 411.5 152.2 415.1 162.4 429.6C197.2 479.4 254.8 511.9 320 511.9C426 511.9 512 425.9 512 319.9C512 213.9 426 128 320 128z"
    />
  </Svg>
);

export const SearchIcon: React.FC<{ size?: number; color?: string }> = ({ size = 16, color = CB.iconSubtle }) => (
  <Svg size={size}>
    <path
      fill={color}
      d="M480 272C480 317.9 465.1 360.3 440 394.7L566.6 521.4C579.1 533.9 579.1 554.2 566.6 566.7C554.1 579.2 533.8 579.2 521.3 566.7L394.7 440C360.3 465.1 317.9 480 272 480C157.1 480 64 386.9 64 272C64 157.1 157.1 64 272 64C386.9 64 480 157.1 480 272zM272 416C351.5 416 416 351.5 416 272C416 192.5 351.5 128 272 128C192.5 128 128 192.5 128 272C128 351.5 192.5 416 272 416z"
    />
  </Svg>
);

/* Checkbook line icons — currentColor, so they follow the text of their tag. */
export const BadgeCheckIcon: React.FC = () => (
  <Svg size={12}>
    <path d="M144 336L272 464L496 192" fill="none" stroke="currentColor" strokeWidth={88} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const BadgeAlertIcon: React.FC = () => (
  <Svg size={12}>
    <circle cx="320" cy="320" r="232" fill="none" stroke="currentColor" strokeWidth={64} />
    <path d="M320 200L320 344" fill="none" stroke="currentColor" strokeWidth={72} strokeLinecap="round" />
    <circle cx="320" cy="440" r="44" fill="currentColor" />
  </Svg>
);

/* Checkbook line icons — neutral #727272 (§10). */
export const EditIcon: React.FC<{ size?: number; color?: string }> = ({ size, color = CB.iconNeutral }) => (
  <Svg size={size}>
    <path d="M400 128L512 240L256 496L128 512L144 384Z M352 176L464 288" fill="none" stroke={color}
      strokeWidth={48} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const CloseIcon: React.FC<{ size?: number }> = ({ size }) => (
  <Svg size={size}>
    <path d="M192 192L448 448M448 192L192 448" fill="none" stroke={CB.iconNeutral} strokeWidth={64} strokeLinecap="round" />
  </Svg>
);

/** Chevron right when closed, down when open (expand row / section). */
export const ChevronIcon: React.FC<{ open: boolean; size?: number }> = ({ open, size = 16 }) => (
  <Svg size={size}>
    <path d={open ? "M176 256L320 400L464 256" : "M256 176L400 320L256 464"} fill="none" stroke={CB.iconNeutral}
      strokeWidth={64} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

/* Font Awesome Free 7 — rotate-left */
export const UndoIcon: React.FC<{ size?: number }> = ({ size }) => (
  <Svg size={size}>
    <path
      fill={CB.iconNeutral}
      d="M88 256L232 256C241.7 256 250.5 250.2 254.2 241.2C257.9 232.2 255.9 221.9 249 215L202.3 168.3C277.6 109.7 386.6 115 455.8 184.2C530.8 259.2 530.8 380.7 455.8 455.7C380.8 530.7 259.3 530.7 184.3 455.7C174.1 445.5 165.3 434.4 157.9 422.7C148.4 407.8 128.6 403.4 113.7 412.9C98.8 422.4 94.4 442.2 103.9 457.1C113.7 472.7 125.4 487.5 139 501C239 601 401 601 501 501C601 401 601 239 501 139C406.8 44.7 257.3 39.3 156.7 122.8L105 71C98.1 64.2 87.8 62.1 78.8 65.8C69.8 69.5 64 78.3 64 88L64 232C64 245.3 74.7 256 88 256z"
    />
  </Svg>
);

/* SVG Repo "Floppy Disk Bold" — Phosphor Bold Icons by phosphor, MIT License, Copyright (c) Phosphor Icons.
   Keep this notice (MIT requires it). Replaced the old save-floppy icon (license unknown). 256-unit path ×2.5. */
export const SaveIcon: React.FC<{ size?: number; color?: string }> = ({ size, color = CB.iconNeutral }) => (
  <Svg size={size}>
    <g transform="scale(2.5)" fill={color}>
      <path d="M222.14258,77.17151,178.83105,33.861a19.86751,19.86751,0,0,0-14.14453-5.86133H48a20.02229,20.02229,0,0,0-20,20v160a20.02229,20.02229,0,0,0,20,20H79.82593c.05859.001.11523.00879.17407.00879s.11548-.00781.17407-.00879h95.65186c.05859.001.11523.00879.17407.00879s.11548-.00781.17407-.00879H208a20.02229,20.02229,0,0,0,20-20V91.31409A19.86906,19.86906,0,0,0,222.14258,77.17151ZM164,203.99963H92V156.00842h72Zm40,0H188V152.00842a20.02229,20.02229,0,0,0-20-20H88a20.02229,20.02229,0,0,0-20,20v51.99121H52v-152H163.02832L204,92.97034ZM164,80.0094a12.0006,12.0006,0,0,1-12,12H96a12,12,0,0,1,0-24h56A12.0006,12.0006,0,0,1,164,80.0094Z" />
    </g>
  </Svg>
);

/* SVG Repo "Alt Split" (32-unit path ×20) — Batch Interface Oval Icons by Adam Whitcroft,
   MIT License, Copyright (c) Adam Whitcroft. Keep this notice (MIT requires it). */
export const AllocateIcon: React.FC<{ size?: number; color?: string }> = ({ size, color = CB.iconNeutral }) => (
  <Svg size={size}>
    <path
      fill={color}
      transform="scale(20)"
      d="M0.032 26.336q-0.096-0.576 0.128-1.12t0.704-0.864 1.152-0.352h1.984v-4q0-2.464 1.728-4.224t4.256-1.76h12q0.8 0 1.408-0.576t0.608-1.44v-9.984q0-0.832 0.576-1.408t1.44-0.608 1.408 0.608 0.576 1.408v9.984q0 2.496-1.76 4.256t-4.256 1.76h-12q-0.832 0-1.408 0.576t-0.576 1.408v4h2.016q0.64 0 1.152 0.384t0.704 0.864 0.096 1.12-0.544 1.056l-4 4q-0.64 0.608-1.44 0.608t-1.408-0.608l-4-4q-0.48-0.48-0.544-1.088zM20.032 26.368q-0.096-0.608 0.128-1.152t0.704-0.864 1.152-0.352h1.984v-4.256q1.536-0.32 2.336-0.832t1.664-1.664v6.752l2.016 0.032q0.64 0 1.152 0.352t0.704 0.896 0.096 1.12-0.544 1.024l-4 4.032q-0.64 0.576-1.44 0.576t-1.376-0.576l-4-4.032q-0.48-0.448-0.576-1.056z"
    />
  </Svg>
);

/* Status-label icons — currentColor, 14px (§8). */
const CheckCircleIcon: React.FC = () => (
  <Svg size={14}>
    <circle cx="320" cy="320" r="232" fill="none" stroke="currentColor" strokeWidth={56} />
    <path d="M216 328L288 400L432 248" fill="none" stroke="currentColor" strokeWidth={56} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);
const ClockIcon: React.FC = () => (
  <Svg size={14}>
    <circle cx="320" cy="320" r="232" fill="none" stroke="currentColor" strokeWidth={56} />
    <path d="M320 192L320 320L408 376" fill="none" stroke="currentColor" strokeWidth={56} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);
const DashedCircleIcon: React.FC = () => (
  <Svg size={14}>
    <circle cx="320" cy="320" r="232" fill="none" stroke="currentColor" strokeWidth={56} strokeDasharray="91 91" strokeLinecap="round" />
  </Svg>
);
const DotCircleIcon: React.FC = () => (
  <Svg size={14}>
    <circle cx="320" cy="320" r="232" fill="none" stroke="currentColor" strokeWidth={56} />
    <circle cx="320" cy="320" r="80" fill="currentColor" />
  </Svg>
);
const MinusCircleIcon: React.FC = () => (
  <Svg size={14}>
    <circle cx="320" cy="320" r="232" fill="none" stroke="currentColor" strokeWidth={56} />
    <path d="M216 320L424 320" fill="none" stroke="currentColor" strokeWidth={56} strokeLinecap="round" />
  </Svg>
);

/* SVG Repo "External Link" — Mt Web Interface Icons by moneytree, Public Domain (PD License): no notice required,
   kept here as the source record. 1024-unit viewBox, currentColor, 12px. */
export const LinkIcon: React.FC = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width={12} height={12} aria-hidden="true" fill="currentColor">
    <path d="M960 704c-35.346 0-64 28.654-64 64v64c0 35.346-28.654 64-64 64H192c-35.346 0-64-28.654-64-64V192c0-35.346 28.654-64 64-64h64c35.346 0 64-28.654 64-64S291.346 0 256 0h-64C85.961 0 0 85.961 0 192v640c0 106.039 85.961 192 192 192h640c106.039 0 192-85.961 192-192v-64c0-35.346-28.654-64-64-64z" />
    <path d="M1023.876 51.52c0-1.92 0-3.84-1.6-5.44a63.957 63.957 0 00-1.92-6.4 63.973 63.973 0 00-3.2-6.4s0-3.2-2.56-4.8a63.989 63.989 0 00-17.6-17.6L991.876 8l-6.08-3.2-6.72-1.92h-5.44A64.028 64.028 0 00959.876 0h-384c-35.346 0-64 28.654-64 64s28.654 64 64 64h229.44l-370.56 370.88c-25.007 25.007-25.007 65.553 0 90.56s65.553 25.007 90.56 0l370.56-370.88V448c0 35.346 28.654 64 64 64s64-28.654 64-64V64c.407-4.15.407-8.33 0-12.48z" />
  </svg>
);

/** Sort chevrons: both halves idle grey; the active direction darkens (§7). */
export const SortIcon: React.FC<{ direction: "asc" | "desc" | null }> = ({ direction }) => {
  const idle = CB.sortIdle;
  const on = tokens.colorNeutralForeground1;
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640" width={18} height={18} aria-hidden="true"
      style={{ marginLeft: 4, flexShrink: 0 }}>
      <path d="M208 272L320 160L432 272" fill="none" stroke={direction === "asc" ? on : idle}
        strokeWidth={64} strokeLinecap="round" strokeLinejoin="round" />
      <path d="M208 368L320 480L432 368" fill="none" stroke={direction === "desc" ? on : idle}
        strokeWidth={64} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};

// ─── Choice controls (§6.1) ─────────────────────────────────────────────────

const choiceRow = {
  padding: "5px",
  borderRadius: "5px",
  transitionProperty: "background-color",
  transitionDuration: "120ms",
  ":hover": { backgroundColor: CB.controlHoverBg },
  ":has(input:disabled):hover": { backgroundColor: "transparent" },
} as const;

export const useChoiceStyles = makeStyles({
  checkbox: {
    ...choiceRow,
    ":hover .fui-Checkbox__label": { color: CB.brand },
    ":hover .fui-Checkbox__input:enabled:not(:checked) ~ .fui-Checkbox__indicator": {
      ...shorthands.borderColor(`${CB.brand} !important`),
    },
  },
  /** Grid select cells: no row padding, so the column stays 44px. */
  checkboxBare: {
    ":hover .fui-Checkbox__input:enabled:not(:checked) ~ .fui-Checkbox__indicator": {
      ...shorthands.borderColor(`${CB.brand} !important`),
    },
  },
  checkboxBox: {
    width: "18px",
    height: "18px",
    borderRadius: "4px",
    border: `1.5px solid ${CB.controlLine}`,
  },
});

// ─── Buttons (§5) ───────────────────────────────────────────────────────────

const disabledButton = { opacity: 0.7, filter: "saturate(0)", cursor: "not-allowed" } as const;

/**
 * Normal button size (§5): 14px label, 8px 10px padding, 16px icon, 8px between icon and label.
 * The gap is column-gap, so an icon-only button stays centred. Every sized variant spreads it;
 * merge buttons.larger after a variant for the previous, larger size.
 */
export const buttonSize = {
  fontSize: "14px",
  ...shorthands.padding("8px", "10px"),
  columnGap: "8px",
  "& .fui-Button__icon": { marginLeft: "0", marginRight: "0", width: "16px", height: "16px", fontSize: "16px" },
  "& .fui-Button__icon svg": { width: "16px", height: "16px" },
};

export const useButtonStyles = makeStyles({
  /** Action (default): subtle, icon + 14px label. */
  action: {
    color: tokens.colorNeutralForeground1,
    ...buttonSize,
    ":disabled": disabledButton,
    "&[aria-disabled='true']": disabledButton,
  },
  /** Destructive: action spec, red label. */
  destructive: {
    color: CB.danger,
    ...buttonSize,
    ":hover": { color: CB.danger },
    ":hover:active": { color: CB.danger },
    ":disabled": disabledButton,
    "&[aria-disabled='true']": disabledButton,
  },
  /** Add / Split: add-green label and icon. */
  add: {
    color: CB.addText,
    ...buttonSize,
    "& .fui-Button__icon [fill]:not([fill='none'])": { fill: "currentColor" },
    ":hover": { color: CB.addText },
    ":hover:active": { color: CB.addText },
    ":disabled": disabledButton,
    "&[aria-disabled='true']": disabledButton,
  },
  /** Red text colour only, so an icon-only delete button tints red. */
  redTone: {
    color: CB.danger,
    "& .fui-Button__icon [stroke]": { stroke: "currentColor" },
    ":hover": { color: CB.danger },
    ":hover:active": { color: CB.danger },
  },
  /** Icon-only: 30px square, 16px icon. Always pair with aria-label + Tooltip. */
  icon: {
    minWidth: "30px",
    width: "30px",
    height: "30px",
    ...shorthands.padding("0"),
    ":disabled": disabledButton,
    "&[aria-disabled='true']": disabledButton,
  },
  /**
   * Bordered: border, label and icon share the button's text colour in every state.
   * Compose through borderedClass() so the tinted hover comes with it.
   */
  bordered: {
    ...shorthands.border("1px", "solid", "currentColor"),
    "& .fui-Button__icon": { color: "inherit" },
    "& .fui-Button__icon [fill]:not([fill='none'])": { fill: "currentColor" },
    "& .fui-Button__icon [stroke]": { stroke: "currentColor" },
    ":hover": { ...shorthands.borderColor("currentColor"), "& .fui-Button__icon": { color: "inherit" } },
    ":hover:active": { ...shorthands.borderColor("currentColor"), "& .fui-Button__icon": { color: "inherit" } },
  },
  /** Colored hover: the background takes a tint of the button's text colour. */
  coloredHover: {
    ":hover": { backgroundColor: "color-mix(in srgb, currentColor 10%, transparent)", "& .fui-Button__icon": { color: "inherit" } },
    ":hover:active": { backgroundColor: "color-mix(in srgb, currentColor 18%, transparent)", "& .fui-Button__icon": { color: "inherit" } },
    ":disabled:hover": { backgroundColor: "transparent" },
    "&[aria-disabled='true']:hover": { backgroundColor: "transparent" },
    "&[aria-disabled='true']:hover:active": { backgroundColor: "transparent" },
  },
  /**
   * Solid: no border, filled, white label and icon; darker on hover, much darker when pressed.
   * Brand blue unless solidDanger is merged after it.
   */
  solid: {
    ...buttonSize,
    ...shorthands.borderStyle("none"),
    backgroundColor: `var(--cb-btn-tone, ${CB.brand})`,
    color: "#fff",
    "& .fui-Button__icon": { color: "#fff" },
    "& .fui-Button__icon [fill]:not([fill='none'])": { fill: "#fff" },
    "& .fui-Button__icon [stroke]": { stroke: "#fff" },
    ":hover": {
      backgroundColor: `color-mix(in srgb, var(--cb-btn-tone, ${CB.brand}) 85%, #000)`,
      color: "#fff",
      "& .fui-Button__icon": { color: "#fff" },
    },
    ":hover:active": {
      backgroundColor: `color-mix(in srgb, var(--cb-btn-tone, ${CB.brand}) 62%, #000)`,
      color: "#fff",
      "& .fui-Button__icon": { color: "#fff" },
    },
    ":disabled": { ...disabledButton, color: "#fff" },
    ":disabled:hover": { backgroundColor: `var(--cb-btn-tone, ${CB.brand})` },
  },
  solidDanger: { "--cb-btn-tone": CB.danger },
  /**
   * Minor action: adds or removes an item within the main component (Split, Remove).
   * Size only: merge it last, over a variant and its bordered / coloredHover classes.
   */
  minorAction: {
    fontSize: "12px",
    ...shorthands.padding("6px", "10px"),
    "& .fui-Button__icon": { marginLeft: "0", marginRight: "0", width: "16px", height: "16px", fontSize: "16px" },
    "& .fui-Button__icon svg": { width: "16px", height: "16px" },
  },
  /**
   * Larger: the previous normal size (10px 14px padding, 20px icon, 6px gap).
   * Size only: merge it after a variant and its bordered / coloredHover classes.
   */
  larger: {
    ...shorthands.padding("10px", "14px"),
    columnGap: "6px",
    "& .fui-Button__icon": { marginLeft: "0", marginRight: "0", width: "20px", height: "20px", fontSize: "20px" },
    "& .fui-Button__icon svg": { width: "20px", height: "20px" },
  },
  /** Load more: full width, 40px, link blue. */
  loadMore: {
    width: "100%",
    minHeight: "40px",
    justifyContent: "center",
    fontWeight: 600,
    fontSize: "15px",
    borderRadius: 0,
    color: CB.link,
    ":hover": { color: CB.linkHover },
    ":hover:active": { color: CB.linkHover },
  },
});

/**
 * §5 standard: a button outside a table row is bordered with a colored hover. Inside a table,
 * use buttons.coloredHover alone. Pass false only when a design says otherwise.
 */
export const borderedClass = (b: { bordered: string; coloredHover: string }, coloredHover = true): string =>
  mergeClasses(b.bordered, coloredHover && b.coloredHover);

// ─── Numeric inputs: Money ($) / Quantity (#) (§6.2) ────────────────────────

type NumericKind = "money" | "quantity";

const fmtCache = new Map<string, Intl.NumberFormat>();
const nf = (min: number, max: number): Intl.NumberFormat => {
  const key = `${min}:${max}`;
  let f = fmtCache.get(key);
  if (!f) {
    f = new Intl.NumberFormat("en-US", { minimumFractionDigits: min, maximumFractionDigits: max });
    fmtCache.set(key, f);
  }
  return f;
};
const USD = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** "$1,250.50" — read-only text and totals (no box). */
export const formatMoney = (n: number | null): string => (n === null ? "" : USD.format(n));
/** Unfocused text inside the box: "1,250.50" / "1,200". */
export const formatInBox = (kind: NumericKind, n: number | null, decimals: number): string =>
  n === null ? "" : nf(kind === "money" ? 2 : 0, decimals).format(n);
/** Focused text: "1250.50" / "1200". */
export const rawNumber = (kind: NumericKind, n: number | null): string =>
  n === null ? "" : kind === "money" && !Number.isInteger(n) ? n.toFixed(2) : String(n);
/** null = empty, NaN = invalid. */
export const parseNumber = (kind: NumericKind, text: string, decimals: number): number | null => {
  const c = text.replace(/[^0-9.-]/g, "");
  if (c === "") return null;
  const n = Number(c);
  if (!Number.isFinite(n)) return NaN;
  const f = 10 ** decimals;
  if (kind === "quantity") return n < 0 || Math.round(n * f) / f !== n ? NaN : n; // reject, don't round
  return Math.round(n * f) / f; // money: round to cents
};

const useNumericStyles = makeStyles({
  box: {
    backgroundColor: CB.inputFill,
    border: "1px solid transparent",
    borderRadius: "6px",
    minHeight: "32px",
    paddingLeft: "10px",
    paddingRight: "10px",
    columnGap: "8px",
    ":hover": { backgroundColor: "#fff", ...shorthands.borderColor(`${CB.inputHover} !important`) },
    ":focus-within": {
      backgroundColor: "#fff",
      ...shorthands.borderColor(`${CB.brand} !important`),
      boxShadow: `0 0 0 3px ${CB.focusRing}`,
    },
    "::after": { display: "none" },
    "& input": {
      textAlign: "right",
      fontVariantNumeric: "tabular-nums",
      paddingLeft: 0,
      paddingRight: 0,
      minWidth: 0,
    },
  },
  invalid: {
    ...shorthands.borderColor(`${CB.error} !important`),
    boxShadow: `0 0 0 3px ${CB.errorRing}`,
  },
  prefix: { color: CB.adornment, fontSize: "14px", fontWeight: 700, userSelect: "none" },
});

export interface NumericInputProps {
  value: number | null;
  /** Called only when the number changed. */
  onCommit: (value: number | null) => void;
  /** Called when the typed text is rejected (old value is kept). */
  onInvalid?: () => void;
  /** Quantity only; money is always 2. */
  decimals?: number;
  disabled?: boolean;
  className?: string;
  /**
   * Also commit every valid keystroke (Esc still restores the value the box had
   * on focus). For batch edits whose totals / Save state must track typing.
   */
  live?: boolean;
  "aria-label"?: string;
}

// Plain functions (not React.FC) so no implicit `children` is spread onto <Input>.
export const NumericInput = ({
  kind,
  value,
  onCommit,
  onInvalid,
  decimals,
  disabled,
  className,
  live,
  ...aria
}: NumericInputProps & { kind: NumericKind }): JSX.Element => {
  const s = useNumericStyles();
  const dec = kind === "money" ? 2 : decimals ?? 0;
  const [focused, setFocused] = React.useState(false);
  const [draft, setDraft] = React.useState("");
  const [invalid, setInvalid] = React.useState(false);
  const cancel = React.useRef(false);
  const justFocused = React.useRef(false);
  const startValue = React.useRef<number | null>(value);

  return (
    <Input
      {...aria}
      type="text"
      inputMode={kind === "money" || dec > 0 ? "decimal" : "numeric"}
      appearance="outline"
      className={mergeClasses(s.box, invalid && s.invalid, className)}
      contentBefore={
        <span className={s.prefix} aria-hidden="true">
          {kind === "money" ? "$" : "#"}
        </span>
      }
      disabled={disabled}
      placeholder={kind === "money" ? "0.00" : "0"}
      value={focused ? draft : formatInBox(kind, value, dec)}
      onFocus={(e) => {
        const el = e.currentTarget;
        setInvalid(false);
        startValue.current = value;
        setDraft(rawNumber(kind, value));
        setFocused(true);
        justFocused.current = true;
        // After the raw value renders. select() also focuses in Chromium, so
        // only select if the box still has focus (a fast Tab/blur must win).
        requestAnimationFrame(() => {
          if (el.ownerDocument.activeElement === el) el.select();
        });
      }}
      onMouseUp={(e) => {
        // keep the selection made on click-focus
        if (justFocused.current) {
          e.preventDefault();
          justFocused.current = false;
        }
      }}
      onChange={(_e, d) => {
        const next = d.value.replace(/[^0-9.-]/g, "");
        setDraft(next);
        if (live) {
          const n = parseNumber(kind, next, dec);
          if (!(n !== null && Number.isNaN(n)) && n !== value) onCommit(n);
        }
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          cancel.current = true;
          if (live && value !== startValue.current) onCommit(startValue.current);
          e.currentTarget.blur();
        }
      }}
      onBlur={() => {
        setFocused(false);
        justFocused.current = false;
        if (cancel.current) {
          cancel.current = false;
          return;
        }
        const n = parseNumber(kind, draft, dec);
        if (n !== null && Number.isNaN(n)) {
          setInvalid(true);
          onInvalid?.();
          return;
        }
        if (n !== value) onCommit(n);
      }}
    />
  );
};

export const MoneyInput = (p: Omit<NumericInputProps, "decimals">): JSX.Element => (
  <NumericInput kind="money" {...p} />
);
export const QuantityInput = (p: NumericInputProps): JSX.Element => <NumericInput kind="quantity" {...p} />;

// ─── Tags: Chip / ChipList / Badge (§8) ─────────────────────────────────────

/** Attribute type → dot hue, in this order. New types get the next hue here. */
export const CHIP_HUES: Record<string, string> = {
  category: "#16a34a",
  qtyType: "#2563eb",
  class: "#7c3aed",
  origin: "#d97706",
  phase: "#0d9488",
  priority: "#db2777",
  fundingMode: "#4f46e5",
  lin: "#0891b2",
  country: "#65a30d",
  // TurnInBuilder: Itemized Detail chips (TDC green, MDEP blue, as on the Itemized Details Grid).
  tdc: "#16a34a",
  mdep: "#2563eb",
  // SwapBuilder: Prioritization Funding line chips (next approved hues: violet, amber, teal).
  fund: "#7c3aed",
  sag: "#d97706",
  pg: "#0d9488",
  // SwapBuilder: "Allocated to" chip on a sent amount the receiver has placed.
  allocated: "#16a34a",
  // SwapBuilder: FUNDED chip (abbreviated amount) first on a Requirement Funding line.
  funded: "#16a34a",
};

export type StatusKind = "success" | "warning" | "danger" | "info" | "neutral";
export const STATUS: Record<StatusKind, { bg: string; fg: string; Icon: React.FC }> = {
  success: { bg: "#e2fcdc", fg: "#14532d", Icon: CheckCircleIcon },
  warning: { bg: "#fef3c7", fg: "#78350f", Icon: ClockIcon },
  danger: { bg: "#fee2e2", fg: "#7f1d1d", Icon: DashedCircleIcon },
  info: { bg: "#dbeafe", fg: "#1e3a8a", Icon: DotCircleIcon },
  neutral: { bg: "#f3f4f6", fg: "#374151", Icon: MinusCircleIcon },
};

const useTagStyles = makeStyles({
  chips: { display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "6px" },
  chip: {
    display: "inline-flex",
    alignItems: "center",
    columnGap: "6px",
    height: "24px",
    padding: "0 8px",
    boxSizing: "border-box",
    backgroundColor: "#fff",
    border: `1px solid ${CB.chipLine}`,
    borderRadius: "6px",
    fontSize: "12px",
    fontWeight: 400,
    lineHeight: 1,
    whiteSpace: "nowrap",
    color: CB.chipLabel,
  },
  chipValue: { fontWeight: 600, color: CB.chipValue },
  dot: { width: "8px", height: "8px", borderRadius: "50%", flexShrink: 0 },
  more: {
    height: "24px",
    padding: "0 8px",
    backgroundColor: "#fff",
    border: `1px dashed ${CB.chipMoreLine}`,
    borderRadius: "6px",
    fontFamily: "inherit",
    fontSize: "12px",
    fontWeight: 600,
    color: CB.chipMoreText,
    cursor: "pointer",
    ":hover": { backgroundColor: "color-mix(in srgb, currentColor 10%, transparent)" },
    ":hover:active": { backgroundColor: "color-mix(in srgb, currentColor 18%, transparent)" },
  },
  popover: { display: "flex", flexWrap: "wrap", gap: "6px", maxWidth: "300px", padding: "10px" },
  badge: {
    display: "inline-flex",
    alignItems: "center",
    columnGap: "4px",
    height: "20px",
    padding: "0 6px",
    borderRadius: "4px",
    color: "#fff",
    fontSize: "10.5px",
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: "0.05em",
    lineHeight: 1,
    whiteSpace: "nowrap",
  },
  status: {
    display: "inline-flex",
    alignItems: "center",
    columnGap: "6px",
    height: "24px",
    padding: "0 12px",
    boxSizing: "border-box",
    borderRadius: "999px",
    fontSize: "11px",
    fontWeight: 600,
    lineHeight: 1,
    whiteSpace: "nowrap",
    "& svg": { flexShrink: 0 },
  },
  // Brand-blue pill — StatusLabel's shape without the leading icon.
  label: {
    display: "inline-flex",
    alignItems: "center",
    columnGap: "6px",
    height: "24px",
    padding: "0 10px",
    boxSizing: "border-box",
    maxWidth: "100%",
    borderRadius: "999px",
    border: "none",
    backgroundColor: CB.labelBg,
    color: CB.brandPressed,
    fontFamily: "inherit",
    fontSize: "11px",
    fontWeight: 600,
    lineHeight: 1,
    "& svg": { flexShrink: 0 },
  },
  // Hyperlink label = label + leading link icon, clickable.
  labelButton: {
    cursor: "pointer",
    ":hover": { backgroundColor: CB.labelBgHover },
    ":focus-visible": { outline: `2px solid ${CB.brand}`, outlineOffset: "2px" },
  },
  // Long values ellipsize inside the pill instead of stretching the column.
  labelText: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  itemName: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "4px 8px",
    fontWeight: tokens.fontWeightSemibold,
  },
});

/** Tinted pill with its icon: where a record *stands* (§8). Own column. */
export const StatusLabel: React.FC<{ kind: StatusKind; children: React.ReactNode }> = ({ kind, children }) => {
  const s = useTagStyles();
  const { bg, fg, Icon } = STATUS[kind];
  return (
    <span className={s.status} style={{ backgroundColor: bg, color: fg, border: `1px solid color-mix(in srgb, ${fg} 28%, ${bg})` }}>
      <Icon />
      {children}
    </span>
  );
};

const useErrorBarStyles = makeStyles({
  bar: {
    boxSizing: "border-box",
    width: "100%",
    ...shorthands.padding("10px", "14px"),
    backgroundColor: CB.errorBarBg,
    ...shorthands.borderLeft("3px", "solid", CB.error),
    ...shorthands.borderRadius("6px"),
    color: CB.errorBarText,
    fontFamily: tokens.fontFamilyBase,
    fontSize: "14px",
    lineHeight: "20px",
  },
});

/** Error bar (§8 Feedback): pale red fill, 3px red left rule, red text, no icon. Announced as an alert. */
export const ErrorBar: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const s = useErrorBarStyles();
  return (
    <div role="alert" className={s.bar}>
      {children}
    </div>
  );
};

const useSeparatorStyles = makeStyles({
  separator: {
    flexShrink: 0,
    alignSelf: "stretch",
    width: "100%",
    height: "1px",
    backgroundColor: tokens.colorNeutralStroke2,
    ...shorthands.margin("8px", "0"),
  },
  /** Heavier rule above each Prioritization / package, so groups read apart from their parts. */
  strong: { height: "2px", backgroundColor: tokens.colorNeutralStroke1 },
});

/**
 * Separator (§8): 1px full-width rule between groups in a section. Sections are flex columns
 * with an 8px gap; the separator adds 8px margin on each side, so 16px each way. Decorative.
 * `strong`: 2px and darker — above each Prioritization (Sending) / package (Receiving).
 */
export const Separator: React.FC<{ strong?: boolean }> = ({ strong }) => {
  const s = useSeparatorStyles();
  return <div aria-hidden="true" className={mergeClasses(s.separator, strong && s.strong)} />;
};

const useNoticeBarStyles = makeStyles({
  info: { backgroundColor: "#f0f7ff", ...shorthands.borderLeft("3px", "solid", CB.brand), color: CB.brandPressed },
  warning: { backgroundColor: "#fffbeb", ...shorthands.borderLeft("3px", "solid", "#d97706"), color: "#78350f" },
});

/** Info / warning counterpart of ErrorBar: pale tint, 3px left rule, tinted text, no icon. */
export const NoticeBar: React.FC<{ kind: "info" | "warning"; children: React.ReactNode }> = ({ kind, children }) => {
  const e = useErrorBarStyles();
  const s = useNoticeBarStyles();
  return (
    <div role="status" className={mergeClasses(e.bar, s[kind])}>
      {children}
    </div>
  );
};

/**
 * Label: brand-blue pill with no icon — what a record *is*, as plain text.
 * `title` shows the full text when it ellipsizes.
 */
export const TagLabel: React.FC<{ children: React.ReactNode; title?: string }> = ({ children, title }) => {
  const s = useTagStyles();
  return (
    <span className={s.label} title={title}>
      <span className={s.labelText}>{children}</span>
    </span>
  );
};

/**
 * Hyperlink label: the Label with a leading link icon, clickable. It always
 * opens the related record in a NEW TAB — the caller passes
 * `openInNewWindow: true` to `navigation.openForm` (the icon promises it).
 */
export const HyperlinkLabel: React.FC<{
  children: React.ReactNode;
  onClick: () => void;
  title?: string;
}> = ({ children, onClick, title }) => {
  const s = useTagStyles();
  return (
    <button
      type="button"
      className={mergeClasses(s.label, s.labelButton)}
      title={title}
      aria-label={title ? `${title} (opens in a new tab)` : undefined}
      onClick={onClick}
    >
      <LinkIcon />
      <span className={s.labelText}>{children}</span>
    </button>
  );
};

export interface ChipData {
  type: string;
  label: string;
  value: string;
}

export const Chip: React.FC<ChipData> = ({ type, label, value }) => {
  const s = useTagStyles();
  return (
    <span className={s.chip}>
      <span className={s.dot} style={{ backgroundColor: CHIP_HUES[type] ?? "#9ca3af" }} aria-hidden="true" />
      {label}: <span className={s.chipValue}>{value}</span>
    </span>
  );
};

/** Max 3 chips; with more, the first 2 + a "+N" button that opens a popover with the rest. */
export const ChipList: React.FC<{ chips: ChipData[] }> = ({ chips }) => {
  const s = useTagStyles();
  if (chips.length === 0) return null;
  const visible = chips.length > 3 ? chips.slice(0, 2) : chips;
  const rest = chips.slice(visible.length);
  return (
    <div className={s.chips}>
      {visible.map((c) => (
        <Chip key={c.type} {...c} />
      ))}
      {rest.length > 0 && (
        // inline keeps the surface inside this control's FluentProvider (theme vars)
        <Popover positioning="below-start" inline>
          <PopoverTrigger disableButtonEnhancement>
            <button type="button" className={s.more} aria-label={`${rest.length} more attributes`}>
              +{rest.length}
            </button>
          </PopoverTrigger>
          <PopoverSurface className={s.popover} aria-label="More attributes">
            {rest.map((c) => (
              <Chip key={c.type} {...c} />
            ))}
          </PopoverSurface>
        </Popover>
      )}
    </div>
  );
};

// ─── Note cell: capped preview + modal (long free text in a table) ──────────

/**
 * Element inside the control's <FluentProvider> that modals mount into.
 * Fluent portals to <body> by default, outside the provider, so the surface and
 * backdrop lose the theme's CSS variables and render transparent. The grid
 * provides this; with no provider the modal falls back to <body>.
 */
export const PortalRootContext = React.createContext<HTMLElement | null>(null);

// Above the grid's sticky header/totals cells (z-index 2) and the form chrome.
const MODAL_Z = 1000000;

const useNoteStyles = makeStyles({
  // 120 x 50 cap; the whole box is the click target.
  cell: { position: "relative", display: "block", width: "120px", height: "50px", cursor: "pointer" },
  preview: {
    boxSizing: "border-box",
    width: "100%",
    height: "100%",
    minHeight: 0,
    maxHeight: "50px",
    cursor: "pointer",
    ":hover": { ...shorthands.borderColor(CB.inputHover) },
    "& textarea": {
      height: "100%",
      minHeight: 0,
      maxHeight: "none",
      cursor: "pointer",
      fontSize: "11px",
      lineHeight: 1,
      overflow: "hidden", // read-only preview: the modal is where you read it all
      resize: "none",
      padding: "4px 6px",
    },
  },
  previewEditable: { backgroundColor: CB.inputFill, ":hover": { backgroundColor: "#fff" } },
  // Bottom-right brand-blue rounded square holding a white icon.
  corner: {
    position: "absolute",
    right: "4px",
    bottom: "4px",
    width: "20px",
    height: "20px",
    padding: 0,
    border: "none",
    borderRadius: "6px",
    backgroundColor: CB.brand,
    color: "#fff",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
    ":hover": { backgroundColor: CB.brandHover },
    ":focus-visible": { outline: `2px solid ${CB.brandPressed}`, outlineOffset: "2px" },
  },
  // 480 x 300, 18px padding. No dimming: a drop shadow lifts it off the form instead.
  surface: {
    width: "480px",
    height: "300px",
    maxWidth: "calc(100vw - 32px)",
    maxHeight: "calc(100vh - 32px)",
    padding: "18px",
    zIndex: MODAL_Z,
    boxShadow: "0 12px 40px rgba(0, 0, 0, 0.30), 0 2px 8px rgba(0, 0, 0, 0.18)",
  },
  // Invisible but still there: it blocks the form behind the modal and gives
  // "click outside to close" something to catch.
  backdrop: { backgroundColor: "transparent", zIndex: MODAL_Z },
  body: { height: "100%", maxHeight: "none" },
  modalTitle: { fontSize: "15px", lineHeight: "20px", fontWeight: 600 },
  modalContent: { display: "flex", flexDirection: "column", minHeight: 0 },
  modalText: {
    display: "flex",
    flexGrow: 1,
    width: "100%",
    minHeight: "120px",
    backgroundColor: "#fff", // read-only: white
    "& textarea": { flexGrow: 1, minHeight: "120px", fontSize: "13px", padding: "0.5rem" },
  },
  modalTextEditable: { backgroundColor: CB.inputFill }, // editable: grey
  // DialogBody is a 3-column grid and DialogActions defaults to only its right
  // columns (~half the modal), which wrapped the buttons. Span the full row.
  modalActions: {
    gridColumnStart: 1,
    gridColumnEnd: -1,
    width: "100%",
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
  },
  // Its own line above the buttons.
  confirmText: { flexBasis: "100%", textAlign: "right", fontWeight: 600 },
});

/**
 * Long free text in a grid cell: a read-only 120x50 preview (11px, line-height
 * 1, no resize) that opens a modal on click. A bottom-right brand-blue button
 * says what the modal does — magnifier / "More" when the text is read-only,
 * pencil / "Edit" when it is editable. Closing the modal with unsaved edits
 * (Close, Esc or a backdrop click) asks first; Save commits and closes.
 */
export const NoteCell: React.FC<{
  value: string;
  /** Modal title, also used in the accessible names. */
  title: string;
  editable: boolean;
  onSave?: (value: string) => void;
}> = ({ value, title, editable, onSave }) => {
  const s = useNoteStyles();
  const portalRoot = React.useContext(PortalRootContext);
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState(value);
  const [confirming, setConfirming] = React.useState(false);
  const dirty = editable && draft !== value;

  const openModal = (): void => {
    setDraft(value);
    setConfirming(false);
    setOpen(true);
  };
  const close = (): void => {
    setOpen(false);
    setConfirming(false);
  };
  /** Close/Esc/backdrop: ask first when there are unsaved edits. */
  const requestClose = (): void => {
    if (confirming) return; // a stray click while asking: keep asking
    if (dirty) setConfirming(true);
    else close();
  };
  const save = (): void => {
    onSave?.(draft);
    close();
  };

  const bordered = borderedClass(useButtonStyles());
  const actionLabel = editable ? "Edit" : "More";
  return (
    <>
      {/* Native title, not a Fluent Tooltip: that one portals to <body> outside the theme and renders transparent. */}
      <span className={s.cell} title={actionLabel} onClick={openModal}>
        <Textarea
          size="small"
          appearance="filled-lighter"
          className={mergeClasses(s.preview, editable && s.previewEditable)}
          readOnly
          tabIndex={-1}
          resize="none"
          value={value}
        />
        <button
          type="button"
          className={s.corner}
          aria-label={`${editable ? "Edit" : "View"} ${title}`}
          onClick={(e) => {
            e.stopPropagation(); // the wrapper's onClick would open it twice
            openModal();
          }}
        >
          {editable ? <EditIcon size={12} color="#fff" /> : <SearchIcon size={12} color="#fff" />}
        </button>
      </span>

      <Dialog
        open={open}
        onOpenChange={(_e, data) => {
          if (!data.open) requestClose();
        }}
      >
        <DialogSurface
          className={s.surface}
          backdrop={{ className: s.backdrop }}
          mountNode={portalRoot ?? undefined}
        >
          <DialogBody className={s.body}>
            <DialogTitle className={s.modalTitle}>{title}</DialogTitle>
            <DialogContent className={s.modalContent}>
              <Textarea
                appearance="outline"
                className={mergeClasses(s.modalText, editable && s.modalTextEditable)}
                readOnly={!editable}
                resize="none"
                value={draft}
                onChange={(_e, data) => setDraft(data.value)}
                textarea={{ "aria-label": title }}
              />
            </DialogContent>
            <DialogActions className={s.modalActions}>
              {confirming ? (
                <>
                  <span className={s.confirmText}>Close without saving your changes?</span>
                  <Button appearance="secondary" className={bordered} onClick={() => setConfirming(false)}>
                    Keep editing
                  </Button>
                  <Button appearance="primary" onClick={close}>
                    Close without saving
                  </Button>
                </>
              ) : (
                <>
                  {editable && (
                    <Button appearance="primary" disabled={!dirty} onClick={save}>
                      Save
                    </Button>
                  )}
                  <Button appearance="secondary" className={bordered} onClick={requestClose}>
                    Close
                  </Button>
                </>
              )}
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </>
  );
};

export type ActionResult = "saving" | "saved" | "error";

/** Item name + the action-result badge inline after it (spinner while saving). */
export const ItemName: React.FC<{ name: React.ReactNode; result?: ActionResult }> = ({ name, result }) => {
  const s = useTagStyles();
  return (
    <div className={s.itemName}>
      <span>{name}</span>
      {result === "saving" && <Spinner size="extra-tiny" aria-label="Saving" />}
      {result === "saved" && (
        <span className={s.badge} style={{ backgroundColor: CB.badgeSaved }}>
          <BadgeCheckIcon />
          Saved
        </span>
      )}
      {result === "error" && (
        <Tooltip content="Save failed — re-check the value" relationship="description">
          <span className={s.badge} style={{ backgroundColor: CB.badgeError }} tabIndex={0}>
            <BadgeAlertIcon />
            Error
          </span>
        </Tooltip>
      )}
    </div>
  );
};

// ─── Abbreviated money + money card (§3, trialled in SwapBuilder) ──────────

const USD_FULL = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const MONEY_UNITS: [number, string][] = [
  [1e12, "T"],
  [1e9, "B"],
  [1e6, "M"],
  [1e3, "K"],
];

/** $3,503,652 → "$3.50M". Two decimals; under $1,000 is the full amount. A reading aid: show the full amount too. */
export function moneyShort(n: number): string {
  const a = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  for (const [unit, suffix] of MONEY_UNITS) {
    // 999,995 rounds up to "$1.00M", not "$1000.00K".
    if (a >= unit * 0.999995) return `${sign}$${(a / unit).toFixed(2)}${suffix}`;
  }
  return USD_FULL.format(n);
}

const useMoneyCardStyles = makeStyles({
  card: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-end",
    rowGap: "2px",
    flexShrink: 0,
    minWidth: "112px",
    boxSizing: "border-box",
    ...shorthands.padding("8px", "12px"),
    ...shorthands.border("1px", "solid", tokens.colorNeutralStroke2),
    ...shorthands.borderRadius("8px"),
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground1,
    textAlign: "right",
    fontVariantNumeric: "tabular-nums",
  },
  title: { fontSize: tokens.fontSizeBase200, fontWeight: 600, opacity: 0.8 },
  big: { fontSize: "28px", lineHeight: "32px", fontWeight: 600, fontFamily: "sans-serif", whiteSpace: "nowrap" },
  small: { fontSize: "16px", fontWeight: 400, whiteSpace: "nowrap", color: tokens.colorNeutralForeground2 },

  // Compacted: no frame, small type — for a panel header or a section heading row.
  compactCard: {
    minWidth: 0,
    rowGap: "4px",
    ...shorthands.padding("0"),
    ...shorthands.border("0", "none"),
    backgroundColor: "transparent",
  },
  compactTitle: { fontSize: "11px", lineHeight: 1.1 },
  compactBig: { fontSize: "18px", lineHeight: 1 },
  compactSmall: { fontSize: "12px", lineHeight: 1 },
});

/** Text colors for a MoneyCard that reports progress against a target. */
export const MONEY_CARD_TONES = {
  success: "#15803d", // dark green — on target
  warning: "#a16207", // dark yellow — not there yet
} as const;

/**
 * Card: title, abbreviated amount, full amount in parentheses underneath.
 * `compacted`: no frame, 11px title / 18px amount / 12px full amount.
 * `tone`: colors all three lines (e.g. Allocated: green when it matches Receiving).
 */
export const MoneyCard: React.FC<{
  title: string;
  amount: number;
  compacted?: boolean;
  tone?: keyof typeof MONEY_CARD_TONES;
}> = ({ title, amount, compacted, tone }) => {
  const s = useMoneyCardStyles();
  const color = tone ? { color: MONEY_CARD_TONES[tone] } : undefined;
  return (
    <div className={mergeClasses(s.card, compacted && s.compactCard)}>
      <span className={mergeClasses(s.title, compacted && s.compactTitle)} style={color}>{title}</span>
      <span className={mergeClasses(s.big, compacted && s.compactBig)} style={color}>{moneyShort(amount)}</span>
      <span className={mergeClasses(s.small, compacted && s.compactSmall)} style={color}>
        ({USD_FULL.format(amount)})
      </span>
    </div>
  );
};

// ─── Collapsible panel (§8) ─────────────────────────────────────────────────

const useCollapsibleStyles = makeStyles({
  root: {
    boxSizing: "border-box",
    width: "100%",
    minWidth: 0,
    ...shorthands.border("1px", "solid", tokens.colorNeutralStroke2),
    ...shorthands.borderRadius("8px"),
    backgroundColor: tokens.colorNeutralBackground1,
  },
  /** Grey bar: title left, optional aside (status labels, a card), chevron button right. */
  header: {
    display: "flex",
    alignItems: "center",
    columnGap: "10px",
    rowGap: "6px",
    flexWrap: "wrap",
    boxSizing: "border-box",
    minHeight: "52px",
    ...shorthands.padding("8px", "8px", "8px", "16px"),
    // Square bottom corners where the body starts; headerClosed rounds them again.
    ...shorthands.borderRadius("7px", "7px", "0", "0"),
    backgroundColor: tokens.colorNeutralBackground2,
    color: tokens.colorNeutralForeground1,
    fontSize: "14px",
    fontWeight: tokens.fontWeightSemibold,
    fontVariantNumeric: "tabular-nums",
    cursor: "pointer",
  },
  /** Closed, the header is the whole panel, so it follows the frame on all four corners. */
  headerClosed: { ...shorthands.borderRadius("7px") },
  title: { flexGrow: 1, flexBasis: "200px", minWidth: 0, wordBreak: "break-word" },
  aside: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    columnGap: "6px",
    rowGap: "6px",
    marginLeft: "auto",
  },
  toggle: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    width: "32px",
    height: "32px",
    ...shorthands.padding("0"),
    ...shorthands.border("0", "none"),
    ...shorthands.borderRadius("6px"),
    backgroundColor: "transparent",
    color: CB.iconNeutral,
    cursor: "pointer",
    ":hover": { backgroundColor: "color-mix(in srgb, currentColor 10%, transparent)" },
    ":active": { backgroundColor: "color-mix(in srgb, currentColor 18%, transparent)" },
    ":focus-visible": { outline: `2px solid ${CB.brand}`, outlineOffset: "1px" },
  },
  body: {
    display: "flex",
    flexDirection: "column",
    rowGap: "8px",
    minWidth: 0,
    ...shorthands.padding("12px", "16px", "16px"),
  },
  // Closed: hidden, not unmounted, so typed amounts and pickers keep their state.
  bodyClosed: { display: "none" },
});

let nextPanelId = 0;

/** Colored collapsible panels (§8): banner fill and frame color. */
export const PANEL_TONES = {
  blue: { banner: "#e8f2ff", border: "#c9daee" },
  aquamarine: { banner: "#e4fbf2", border: "#c4e2d7" },
} as const;

/**
 * Collapsible panel: 1px rounded border (default `var(--colorNeutralStroke2)`), a grey
 * header with the title, an optional `aside` (status labels, a money card) and a chevron
 * button (down when open). A click anywhere on the header toggles, except on a control
 * inside it. The body stays mounted while closed. `tone` colors the banner and frame;
 * `borderColor` overrides the stroke alone.
 */
export const CollapsiblePanel: React.FC<{
  title: React.ReactNode;
  /** Accessible name for the chevron button when `title` is not plain text. */
  label?: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
  defaultOpen?: boolean;
  /** Told after each toggle, so a parent can restore the state when the panel remounts. */
  onOpenChange?: (open: boolean) => void;
  borderColor?: string;
  tone?: keyof typeof PANEL_TONES;
}> = ({ title, label, aside, children, defaultOpen = true, onOpenChange, borderColor, tone }) => {
  const colors = tone ? PANEL_TONES[tone] : undefined;
  const stroke = borderColor ?? colors?.border;
  const s = useCollapsibleStyles();
  const [open, setOpen] = React.useState(defaultOpen);
  const [bodyId] = React.useState(() => `cb-panel-${nextPanelId++}`);
  const name = label ?? (typeof title === "string" ? title : "section");
  const toggle = (): void => {
    setOpen(!open);
    onOpenChange?.(!open);
  };
  const onHeader = (e: React.MouseEvent<HTMLDivElement>): void => {
    if ((e.target as HTMLElement).closest("button, a, input, [role='button'], [role='combobox']")) return;
    toggle();
  };
  return (
    <div className={s.root} style={stroke ? { borderColor: stroke } : undefined}>
      <div
        className={mergeClasses(s.header, !open && s.headerClosed)}
        style={colors ? { backgroundColor: colors.banner } : undefined}
        onClick={onHeader}
      >
        <div className={s.title}>{title}</div>
        {aside && <div className={s.aside}>{aside}</div>}
        <button
          type="button"
          className={s.toggle}
          aria-expanded={open}
          aria-controls={bodyId}
          aria-label={`${open ? "Collapse" : "Expand"} ${name}`}
          onClick={toggle}
        >
          <ChevronIcon open={open} size={20} />
        </button>
      </div>
      <div id={bodyId} className={mergeClasses(s.body, !open && s.bodyClosed)}>
        {children}
      </div>
    </div>
  );
};
