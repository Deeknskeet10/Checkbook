// Checkbook design pieces for the approval controls (Design Documentation.md §2, §5, §8, §10).
// The same file is copied into RealignmentApprovalProcess and TurnInApprovalProcess.
import * as React from "react";
import { makeStyles, mergeClasses, shorthands, Theme, webLightTheme } from "@fluentui/react-components";

export const BRAND = "#2086ff";
const BRAND_HOVER = "#1a74e0";
const BRAND_PRESSED = "#1560bd";
export const BRAND_LIGHT = "#78b6ff";
export const BRAND_DARK = "#104079";
const DANGER = "#9f151e";
const DANGER_HOVER = "#861219";
const DANGER_PRESSED = "#6e0f15";
const LABEL_BG = "#e8f2ff";
const ERROR_LINE = "#d13438";

/** webLightTheme with the softer Checkbook brand blue (§2 "Brand theme"). */
export const checkbookTheme: Theme = {
  ...webLightTheme,
  colorBrandBackground: BRAND,
  colorBrandBackgroundHover: BRAND_HOVER,
  colorBrandBackgroundPressed: BRAND_PRESSED,
  colorBrandBackgroundSelected: BRAND_HOVER,
  colorBrandForeground1: BRAND,
  colorBrandForeground2: BRAND_HOVER,
  colorBrandForegroundLink: BRAND,
  colorBrandForegroundLinkHover: BRAND_HOVER,
  colorBrandForegroundLinkPressed: BRAND_PRESSED,
  colorBrandStroke1: BRAND,
  colorBrandBackground2: LABEL_BG,
  colorBrandBackground2Pressed: "#b3d4ff",
  colorCompoundBrandBackground: BRAND,
  colorCompoundBrandBackgroundHover: BRAND_HOVER,
  colorCompoundBrandBackgroundPressed: BRAND_PRESSED,
  colorCompoundBrandStroke: BRAND,
  colorCompoundBrandStrokeHover: BRAND_HOVER,
  colorCompoundBrandStrokePressed: BRAND_PRESSED,
  colorCompoundBrandForeground1: BRAND,
  colorCompoundBrandForeground1Hover: BRAND_HOVER,
  colorCompoundBrandForeground1Pressed: BRAND_PRESSED,
};

// ─── Icons (§10; 640 grid, currentColor so they follow the button label) ─────

const Svg: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640" width={20} height={20} aria-hidden="true">
    {children}
  </svg>
);

export const BadgeCheckIcon: React.FC = () => (
  <Svg>
    <path d="M144 336L272 464L496 192" fill="none" stroke="currentColor" strokeWidth={72} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const CloseIcon: React.FC = () => (
  <Svg>
    <path d="M192 192L448 448M448 192L192 448" fill="none" stroke="currentColor" strokeWidth={64} strokeLinecap="round" />
  </Svg>
);

// ─── Buttons (§5): subtle, icon + 14px label ────────────────────────────────

const disabledButton = { opacity: 0.7, filter: "saturate(0)", cursor: "not-allowed" } as const;

/** One colour for label and icon at rest, hover and pressed (Fluent recolors both otherwise). */
const tinted = (rest: string, hover: string, pressed: string) => ({
  fontSize: "14px",
  fontWeight: 600,
  color: rest,
  ...shorthands.padding("10px", "14px"),
  "& .fui-Button__icon": { color: "inherit" },
  ":hover": { color: hover, "& .fui-Button__icon": { color: "inherit" } },
  ":hover:active": { color: pressed, "& .fui-Button__icon": { color: "inherit" } },
  ":disabled": { ...disabledButton, color: rest },
});

/** Solid fill for a destructive dialog confirm: white label and icon on red at every state. */
const solid = (fill: string) => ({
  backgroundColor: fill,
  color: "#ffffff",
  "& .fui-Button__icon": { color: "#ffffff" },
});

export const useButtonStyles = makeStyles({
  approve: tinted(BRAND, BRAND_HOVER, BRAND_PRESSED),
  deny: tinted(DANGER, DANGER, DANGER),
  /** Add to appearance="primary" on "Confirm denial". */
  confirmDeny: {
    ...solid(DANGER),
    ":hover": solid(DANGER_HOVER),
    ":hover:active": solid(DANGER_PRESSED),
    ":disabled": { ...disabledButton, ...solid(DANGER) },
  },
});

// ─── Banner (cb-banner, as in RealignmentBuilder) ───────────────────────────

export type BannerKind = "error" | "warn" | "info";

const useBannerStyles = makeStyles({
  base: {
    ...shorthands.padding("8px", "12px"),
    ...shorthands.borderRadius("4px"),
    fontSize: "14px",
    lineHeight: "20px",
    borderLeftWidth: "3px",
    borderLeftStyle: "solid",
    boxSizing: "border-box",
    width: "100%",
    marginTop: "8px",
  },
  error: { backgroundColor: "#fdf3f4", color: "#bc2f32", borderLeftColor: ERROR_LINE },
  warn: { backgroundColor: "#fff9e6", color: "#8a5c00", borderLeftColor: "#e9a100" },
  info: { backgroundColor: LABEL_BG, color: BRAND_PRESSED, borderLeftColor: BRAND },
});

export const Banner: React.FC<{ kind: BannerKind; title?: string; children: React.ReactNode }> = ({
  kind,
  title,
  children,
}) => {
  const s = useBannerStyles();
  return (
    <div role={kind === "error" ? "alert" : "status"} className={mergeClasses(s.base, s[kind])}>
      {title && <strong>{title}: </strong>}
      {children}
    </div>
  );
};
