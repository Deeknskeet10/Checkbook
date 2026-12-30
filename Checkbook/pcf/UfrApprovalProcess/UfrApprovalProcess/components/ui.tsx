// Checkbook design pieces for the approval controls (Design Documentation.md §2, §5, §8, §10).
// The same file is copied into RealignmentApprovalProcess, TurnInApprovalProcess and
// StateSwapApprovalProcess.
import * as React from "react";
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  DialogTrigger,
  FluentProvider,
  makeStyles,
  mergeClasses,
  Portal,
  shorthands,
  Theme,
  tokens,
  webLightTheme,
} from "@fluentui/react-components";

export const BRAND = "#046ce4";
const BRAND_HOVER = "#035fc9";
const BRAND_PRESSED = "#0350a9";
export const BRAND_LIGHT = "#78b6ff";
export const BRAND_DARK = "#104079";
const DANGER = "#9f151e";
const DANGER_HOVER = "#861219";
const DANGER_PRESSED = "#6e0f15";
const LABEL_BG = "#e8f2ff";
const ERROR_LINE = "#d13438";
const SUCCESS = "#107c10";
const ORANGE = "#bc4b09";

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

export const MinusCircleIcon: React.FC = () => (
  <Svg>
    <circle cx="320" cy="320" r="232" fill="none" stroke="currentColor" strokeWidth={56} />
    <path d="M216 320L424 320" fill="none" stroke="currentColor" strokeWidth={56} strokeLinecap="round" />
  </Svg>
);

/* Return — Checkbook line icon: sends a record back to an earlier step (not Undo or Refresh). */
export const ReturnIcon: React.FC = () => (
  <Svg>
    <path d="M240 144L112 272L240 400 M112 272L400 272C470 272 528 330 528 400L528 512" fill="none" stroke="currentColor"
      strokeWidth={56} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

/* SVG Repo "dollar" — Public Domain. 19-unit grid (-5 0 19 19). */
export const DollarIcon: React.FC = () => (
  <Svg>
    <path
      transform="scale(33.6842) translate(5 0)"
      fill="currentColor"
      d="M8.699 11.907a3.005 3.005 0 0 1-1.503 2.578 4.903 4.903 0 0 1-1.651.663V16.3a1.03 1.03 0 1 1-2.059 0v-1.141l-.063-.011a5.199 5.199 0 0 1-1.064-.325 3.414 3.414 0 0 1-1.311-.962 1.029 1.029 0 1 1 1.556-1.347 1.39 1.39 0 0 0 .52.397l.002.001a3.367 3.367 0 0 0 .648.208h.002a4.964 4.964 0 0 0 .695.084 3.132 3.132 0 0 0 1.605-.445c.5-.325.564-.625.564-.851a1.005 1.005 0 0 0-.245-.65 2.06 2.06 0 0 0-.55-.44 2.705 2.705 0 0 0-.664-.24 3.107 3.107 0 0 0-.65-.066 6.046 6.046 0 0 1-1.008-.08 4.578 4.578 0 0 1-1.287-.415A3.708 3.708 0 0 1 1.02 9.04a3.115 3.115 0 0 1-.718-1.954 2.965 2.965 0 0 1 .321-1.333 3.407 3.407 0 0 1 1.253-1.335 4.872 4.872 0 0 1 1.611-.631V2.674a1.03 1.03 0 1 1 2.059 0v1.144l.063.014h.002a5.464 5.464 0 0 1 1.075.368 3.963 3.963 0 0 1 1.157.795A1.03 1.03 0 0 1 6.39 6.453a1.901 1.901 0 0 0-.549-.376 3.516 3.516 0 0 0-.669-.234l-.066-.014a3.183 3.183 0 0 0-.558-.093 3.062 3.062 0 0 0-1.572.422 1.102 1.102 0 0 0-.615.928 1.086 1.086 0 0 0 .256.654l.002.003a1.679 1.679 0 0 0 .537.43l.002.002a2.57 2.57 0 0 0 .703.225h.002a4.012 4.012 0 0 0 .668.053 5.165 5.165 0 0 1 1.087.112l.003.001a4.804 4.804 0 0 1 1.182.428l.004.002a4.115 4.115 0 0 1 1.138.906l.002.002a3.05 3.05 0 0 1 .753 2.003z"
    />
  </Svg>
);

/* SVG Repo "dollar-no" — MIT License. 24-unit grid; stroke 2 (was 1.5) so it reads at 16px. */
export const DollarNoIcon: React.FC = () => (
  <Svg>
    <path
      transform="scale(26.6667)"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M4.62323 5.24841C2.99408 7.02743 2 9.39765 2 12C2 17.5229 6.47715 22 12 22C14.5361 22 16.8517 21.0559 18.6146 19.5 M21.3021 15.6775C21.7525 14.5392 22 13.2985 22 12C22 6.47715 17.5228 2 12 2C10.7687 2 9.58934 2.22255 8.5 2.62961 M9 15C9.64448 15.8593 10.8428 16.3494 12 16.391C13.1141 16.431 14.1901 16.0554 14.6973 15.1933 M12 16.391V18.5 M9.5 9.5C9.5 10.6811 10.3525 11.1647 11.3862 11.5 M15 8.5C14.315 7.81501 13.1087 7.33855 12 7.30872V5.5 M3 3L21 21"
    />
  </Svg>
);

// ─── Buttons (§5): subtle, 14px label + 16px icon, 8px 10px; bordered with a colored hover ──

const disabledButton = { opacity: 0.7, filter: "saturate(0)", cursor: "not-allowed" } as const;

/** One colour for label and icon at rest, hover and pressed (Fluent recolors both otherwise). */
const tinted = (rest: string, hover: string, pressed: string) => ({
  fontSize: "14px",
  fontWeight: 600,
  color: rest,
  ...shorthands.padding("8px", "10px"),
  columnGap: "8px",
  "& .fui-Button__icon svg": { width: "16px", height: "16px" },
  "& .fui-Button__icon": { marginLeft: "0", marginRight: "0", color: "inherit", width: "16px", height: "16px", fontSize: "16px" },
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
  approve: tinted(BRAND, BRAND_HOVER, BRAND_PRESSED),
  /** Green Approve (every stage: State / RI / CSOR / BE): green label and icon, transparent; the green tint shows on hover via coloredHover. */
  approveGreen: tinted(SUCCESS, "#0b6a0b", "#095509"),
  deny: tinted(DANGER, DANGER, DANGER),
  /** Validated but Unfunded and Concur / Non-Conduct (UFR): orange. */
  unfunded: tinted(ORANGE, "#a34107", "#8a3706"),
  /** Larger: the previous normal size. Size only: merge it after approve / deny. */
  larger: {
    ...shorthands.padding("10px", "14px"),
    columnGap: "6px",
    "& .fui-Button__icon": { marginLeft: "0", marginRight: "0", width: "20px", height: "20px", fontSize: "20px" },
    "& .fui-Button__icon svg": { width: "20px", height: "20px" },
  },
  /** Return to an earlier step: gray. */
  gray: tinted("#727272", "#727272", "#727272"),
  /** Dialog Cancel. */
  neutral: { ":disabled": disabledButton },
  /** Solid (§5), red. Add to appearance="primary" on "Confirm denial". */
  confirmDeny: {
    ...solid(DANGER),
    ":hover": solid(DANGER_HOVER),
    ":hover:active": solid(DANGER_PRESSED),
    ":disabled": { ...disabledButton, ...solid(DANGER) },
  },
});

/** Bordered button. Adds the colored hover too; pass false only when a design says otherwise. */
export const borderedClass = (b: { bordered: string; coloredHover: string }, coloredHover = true): string =>
  mergeClasses(b.bordered, coloredHover && b.coloredHover);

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

// ─── Outcome overlay (§8 "Approval process": Approved / Denied) ─────────────

export type Outcome = "approved" | "denied";

const useOutcomeStyles = makeStyles({
  // Fills the whole panel so the overlay reaches every edge: the negative margins cancel the
  // padding of the apps' `root` style (12px 16px) and the side padding puts the stepper back.
  // Taller than the 40px stepper so the 68px circle, label and button fit; the stepper sits centred.
  stage: {
    position: "relative",
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    minHeight: "160px",
    ...shorthands.margin("-12px", "-16px", "0px"),
    ...shorthands.padding("0px", "16px"),
    // Keep the bottom padding only when a message follows the stage.
    ":last-child": { marginBottom: "-12px" },
  },
  overlay: {
    position: "absolute",
    top: "0px",
    right: "0px",
    bottom: "0px",
    left: "0px",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    rowGap: "4px",
    ...shorthands.borderRadius(tokens.borderRadiusMedium),
  },
  circle: {
    boxSizing: "content-box",
    width: "60px",
    height: "60px",
    display: "flex",
    justifyContent: "center",
    ...shorthands.border("4px", "solid", "currentColor"),
    ...shorthands.borderRadius("100%"),
  },
  icon: {
    width: "50px",
    height: "50px",
    ...shorthands.margin("5px"),
  },
  label: {
    fontSize: "18px",
    lineHeight: "24px",
    fontWeight: 600,
  },
  // Success tint / error tint at 50%, so the greyed stepper still shows through.
  approved: { color: SUCCESS, backgroundColor: "rgba(241, 250, 241, 0.5)" },
  denied: { color: ERROR_LINE, backgroundColor: "rgba(253, 243, 244, 0.5)" },
  buttons: {
    display: "flex",
    columnGap: "8px",
    marginTop: "4px",
  },
  button: { fontWeight: 600 },
  reason: {
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
  },
});

/** Element that dialogs mount into; see ModalRoot. */
export const PortalRootContext = React.createContext<HTMLElement | null>(null);

/**
 * Where dialogs open: on <body>, with its own provider. Both parts matter in Dataverse. Dialogs that
 * Fluent opens on <body> by itself lose the theme (no surface, no button colours), and dialogs
 * inside the form make it scroll when they take the focus.
 */
export const ModalRoot: React.FC<{ rootRef: (el: HTMLElement | null) => void }> = ({ rootRef }) => (
  <Portal>
    <FluentProvider theme={checkbookTheme}>
      <div ref={rootRef} />
    </FluentProvider>
  </Portal>
);

/** Above the form chrome. */
const MODAL_Z = 1000000;

/**
 * The look of the Risk Statement modal (UnfundedRequestsGridOpr, designSystem NoteCell): 480px,
 * 18px padding, 15px title, drop shadow instead of dimming, footer across the full width.
 */
export const useModalStyles = makeStyles({
  surface: {
    width: "480px",
    maxWidth: "calc(100vw - 32px)",
    maxHeight: "calc(100vh - 32px)",
    padding: "18px",
    zIndex: MODAL_Z,
    boxShadow: "0 12px 40px rgba(0, 0, 0, 0.30), 0 2px 8px rgba(0, 0, 0, 0.18)",
  },
  // Invisible, but it blocks the form behind and catches "click outside to close".
  backdrop: { backgroundColor: "transparent", zIndex: MODAL_Z },
  // With a text box: 300px tall in total, and the box fills what the text above it leaves.
  tallBody: { minHeight: "262px" },
  title: { fontSize: "15px", lineHeight: "20px", fontWeight: 600 },
  content: { display: "flex", flexDirection: "column", rowGap: "10px", fontSize: "13px", lineHeight: "18px" },
  input: {
    display: "flex",
    flexGrow: 1,
    width: "100%",
    minHeight: "120px",
    backgroundColor: "#f7f7f7",
    ":hover": { backgroundColor: "#ffffff" },
    ":focus-within": { backgroundColor: "#ffffff" },
    "& textarea": { flexGrow: 1, minHeight: "120px", fontSize: "13px", padding: "0.5rem" },
  },
  actions: {
    gridColumnStart: 1,
    gridColumnEnd: -1,
    width: "100%",
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
  },
});

/** "Denial Reason" button under the Denied icon; opens a dialog with one Close button. */
const DenialReason: React.FC<{ reason: string | null }> = ({ reason }) => {
  const s = useOutcomeStyles();
  const tint = useButtonStyles().coloredHover;
  const modal = useModalStyles();
  const bordered = borderedClass(useButtonStyles());
  const mountNode = React.useContext(PortalRootContext) ?? undefined;
  return (
    <Dialog>
      <DialogTrigger disableButtonEnhancement>
        <Button appearance="subtle" size="small" className={mergeClasses(s.button, tint)}>
          Denial Reason
        </Button>
      </DialogTrigger>
      <DialogSurface className={modal.surface} backdrop={{ className: modal.backdrop }} mountNode={mountNode}>
        <DialogBody>
          <DialogTitle className={modal.title}>Denial Reason</DialogTitle>
          <DialogContent className={mergeClasses(modal.content, s.reason)}>{reason ?? "No reason recorded."}</DialogContent>
          <DialogActions className={modal.actions}>
            <DialogTrigger disableButtonEnhancement>
              <Button appearance="secondary" className={bordered}>Close</Button>
            </DialogTrigger>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
};

/**
 * Final state of an approval: the all-inactive stepper (passed as children) under a tinted
 * wash, with a ringed check or X and its label on top. Denied adds the "Denial Reason" button,
 * plus an optional second action.
 */
export const OutcomeStage: React.FC<{
  outcome: Outcome;
  denialReason?: string | null;
  action?: { label: string; disabled: boolean; onClick: () => void };
  children: React.ReactNode;
}> = ({ outcome, denialReason, action, children }) => {
  const s = useOutcomeStyles();
  const tint = useButtonStyles().coloredHover;
  return (
    <div className={s.stage}>
      <div aria-hidden="true">{children}</div>
      <div className={mergeClasses(s.overlay, s[outcome])}>
        <div className={s.circle}>
          {outcome === "approved" ? (
            // Solid flag (flag-solid-icon.svg, 32x32 grid) replaces the check once approved.
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" className={s.icon} aria-hidden="true">
              <path
                fill="currentColor"
                d="M26.5,4.8c-0.3-0.2-0.7-0.2-1,0c-3.5,2.2-6.1,0.8-9-0.8c-3-1.6-6.5-3.4-11-0.7C5.2,3.6,5,3.9,5,4.3V18v0.3V29c0,0.6,0.4,1,1,1s1-0.4,1-1V18.9c3.3-1.8,5.7-0.5,8.5,1c1.9,1,4,2.1,6.4,2.1c1.4,0,3-0.4,4.6-1.4c0.3-0.2,0.5-0.5,0.5-0.9v-14C27,5.3,26.8,5,26.5,4.8z"
              />
            </svg>
          ) : (
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640" className={s.icon} aria-hidden="true">
              <path d="M192 192L448 448M448 192L192 448" fill="none" stroke="currentColor" strokeWidth={64} strokeLinecap="round" />
            </svg>
          )}
        </div>
        <span role="status" className={s.label}>
          {outcome === "approved" ? "Approved" : "Denied"}
        </span>
        {outcome === "denied" && (
          <div className={s.buttons}>
            <DenialReason reason={denialReason ?? null} />
            {action && (
              <Button
                appearance="subtle"
                size="small"
                className={mergeClasses(s.button, tint)}
                disabled={action.disabled}
                onClick={action.onClick}
              >
                {action.label}
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
