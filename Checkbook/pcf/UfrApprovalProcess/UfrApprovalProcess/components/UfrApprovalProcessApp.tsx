import * as React from "react";
import {
  FluentProvider,
  makeStyles,
  mergeClasses,
  shorthands,
  tokens,
  Spinner,
  Text,
  Button,
  Dialog,
  DialogSurface,
  DialogBody,
  DialogTitle,
  DialogActions,
  DialogContent,
  Textarea,
} from "@fluentui/react-components";
import { BadgeCheckIcon, Banner, borderedClass, BRAND, BRAND_DARK, BRAND_LIGHT, checkbookTheme, CloseIcon, DollarIcon, DollarNoIcon, MinusCircleIcon, ModalRoot, OutcomeStage, PortalRootContext, ReturnIcon, useButtonStyles, useModalStyles } from "./ui";
import { Choice, COL, CommentField, isFy27, ReturnAction, UfrProcessView, viewOf } from "./process";

// Inline SVG icons — @fluentui/react-icons v2 pulls in @griffel which needs
// react/jsx-runtime (React 17+), and this project is pinned to React 16.14 to
// match the platform-library version in the manifest.
const IconCheck: React.FC = () => (
  <svg width={20} height={20} viewBox="0 0 20 20" aria-hidden="true">
    <circle cx={10} cy={10} r={9} fill="currentColor" />
    <path
      d="M6 10.5l2.5 2.5L14 7"
      fill="none"
      stroke="#fff"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
// Current: solid dot (r=6), no ring. Upcoming: small dot (r=4). Design Documentation §8 "Approval process".
const IconCurrent: React.FC = () => (
  <svg width={20} height={20} viewBox="0 0 20 20" aria-hidden="true">
    <circle cx={10} cy={10} r={6} fill="currentColor" />
  </svg>
);
const IconFuture: React.FC = () => (
  <svg width={20} height={20} viewBox="0 0 20 20" aria-hidden="true">
    <circle cx={10} cy={10} r={4} fill="currentColor" />
  </svg>
);

// Solid flag (flag-solid-icon.svg, 32x32 grid) rendered at 15x15 — marks the final
// "Completed" step. The 2.5px side margin keeps it on the same 20px footprint as the
// other step icons so labels stay aligned. Design Documentation §8 "Approval process".
const IconFlag: React.FC = () => (
  <svg
    width={15}
    height={15}
    viewBox="0 0 32 32"
    aria-hidden="true"
    style={{ margin: "0 2.5px", flexShrink: 0 }}
  >
    <path
      fill="currentColor"
      d="M26.5,4.8c-0.3-0.2-0.7-0.2-1,0c-3.5,2.2-6.1,0.8-9-0.8c-3-1.6-6.5-3.4-11-0.7C5.2,3.6,5,3.9,5,4.3V18v0.3V29c0,0.6,0.4,1,1,1s1-0.4,1-1V18.9c3.3-1.8,5.7-0.5,8.5,1c1.9,1,4,2.1,6.4,2.1c1.4,0,3-0.4,4.6-1.4c0.3-0.2,0.5-0.5,0.5-0.9v-14C27,5.3,26.8,5,26.5,4.8z"
    />
  </svg>
);

type WebApi = ComponentFramework.WebApi;
type UserSettings = ComponentFramework.UserSettings;

export interface UfrApprovalProcessProps {
  webAPI: WebApi;
  userSettings: UserSettings;
  entityId: string;
  entityName: string;
  isDisabled: boolean;
  width: number;
}

const UFR_ENTITY = "book_unfundedrequests";
/** Default maximum of a multiple-lines column. */
const COMMENT_MAX = 2000;

const useStyles = makeStyles({
  root: {
    // Fill the form cell: the host sizes a virtual control to its content otherwise.
    width: "100%",
    boxSizing: "border-box",
    ...shorthands.padding("12px", "16px"),
    backgroundColor: tokens.colorNeutralBackground2,
    ...shorthands.borderRadius(tokens.borderRadiusMedium),
  },
  // Approval stepper (Design Documentation §8 "Approval process"): steps touch (each overlaps the
  // previous point by the 14px notch), first step rounds its left corners, last step has no right
  // point and rounds its right corners. borderRadius rounds the fill, clipPath cuts the points.
  chevronRow: {
    display: "flex",
    alignItems: "stretch",
    minHeight: "40px",
    columnGap: "0px",
    overflowX: "auto",
  },
  chevron: {
    display: "flex",
    alignItems: "center",
    ...shorthands.gap("8px"),
    ...shorthands.padding("6px", "24px", "6px", "20px"),
    marginLeft: "-14px",
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground3,
    backgroundColor: tokens.colorNeutralBackground4, // inactive step, #f0f0f0
    clipPath: "polygon(0 0, calc(100% - 14px) 0, 100% 50%, calc(100% - 14px) 100%, 0 100%, 14px 50%)",
    flexGrow: 1,
    flexBasis: 0,
    minWidth: "160px",
    boxSizing: "border-box",
    "& svg": { flexShrink: 0 },
  },
  chevronFirst: {
    marginLeft: "0px",
    ...shorthands.borderRadius("8px", "0px", "0px", "8px"),
    clipPath: "polygon(0 0, calc(100% - 14px) 0, 100% 50%, calc(100% - 14px) 100%, 0 100%)",
  },
  chevronLast: {
    ...shorthands.borderRadius("0px", "8px", "8px", "0px"),
    clipPath: "polygon(0 0, 100% 0, 100% 100%, 0 100%, 14px 50%)",
  },
  chevronPast: {
    backgroundColor: BRAND_LIGHT,
    color: BRAND_DARK,
  },
  chevronCurrent: {
    backgroundColor: BRAND,
    color: "#ffffff",
  },
  actionsRow: {
    display: "flex",
    ...shorthands.gap("8px"),
    marginTop: "12px",
    alignItems: "center",
    flexWrap: "wrap",
  },
  helper: {
    color: tokens.colorNeutralForeground3,
    marginLeft: "auto",
  },
  returnButton: { marginLeft: "auto" },
  comment: { whiteSpace: "pre-wrap", overflowWrap: "anywhere" },
});

/** A decision waiting for confirmation, or for a comment. */
interface Pending {
  /** Names the decision; also the confirm button when a comment is asked. */
  label: string;
  text?: string;
  patch: Record<string, unknown>;
  destructive: boolean;
  comment?: CommentField;
}

export const UfrApprovalProcessApp: React.FC<UfrApprovalProcessProps> = ({
  webAPI,
  userSettings,
  entityId,
  entityName,
  isDisabled,
}) => {
  const styles = useStyles();
  const buttons = useButtonStyles();
  const tint = buttons.coloredHover;
  const modal = useModalStyles();
  const [view, setView] = React.useState<UfrProcessView | null>(null);
  const [legacy, setLegacy] = React.useState(false);
  const [userRoles, setUserRoles] = React.useState<Set<string>>(new Set());
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState<Pending | null>(null);
  const [comment, setComment] = React.useState("");
  const [portalRoot, setPortalRoot] = React.useState<HTMLElement | null>(null);
  const cleanId = React.useMemo(() => (entityId || "").replace(/[{}]/g, ""), [entityId]);

  const reload = React.useCallback(async () => {
    if (!cleanId) {
      setLoading(false);
      return;
    }
    try {
      const rec = await webAPI.retrieveRecord(
        entityName || UFR_ENTITY,
        cleanId,
        `?$select=${Object.values(COL).join(",")}`
      );
      const fy27 = isFy27(rec);
      setLegacy(!fy27);
      setView(fy27 ? viewOf(rec) : null);
    } catch (e: any) {
      setError(e?.message ?? "Failed to load the UFR.");
    } finally {
      setLoading(false);
    }
  }, [cleanId, entityName, webAPI]);

  const loadRoles = React.useCallback(async () => {
    const userId = (userSettings.userId || "").replace(/[{}]/g, "");
    if (!userId) return;
    try {
      // Mirror UserRoleHelper on the plugin side: fetch direct role assignments
      // AND roles inherited via team membership. The systemuserroles_association
      // navigation returns only direct assignments; team-derived roles come in
      // through teamroles_association → teammembership_association.
      const filter =
        `systemuserroles_association/any(o:o/systemuserid eq ${userId})` +
        ` or teamroles_association/any(t:t/teammembership_association/any(m:m/systemuserid eq ${userId}))`;
      const resp = await webAPI.retrieveMultipleRecords(
        "role",
        `?$select=name&$filter=${filter}`
      );
      const names = new Set<string>();
      for (const r of resp.entities) {
        if (r.name) names.add(r.name as string);
      }
      setUserRoles(names);
    } catch {
      // Best-effort — if role fetch fails, buttons render disabled and the
      // plugin still enforces authoritatively. Don't surface a scary error.
      setUserRoles(new Set());
    }
  }, [userSettings.userId, webAPI]);

  React.useEffect(() => {
    void reload();
    void loadRoles();
  }, [reload, loadRoles]);

  /** Saves a decision. The plugin sets the process column, so only the decision is sent. */
  const save = async (patch: Record<string, unknown>): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await webAPI.updateRecord(entityName || UFR_ENTITY, cleanId, patch);
      setPending(null);
      await reload();
    } catch (e: any) {
      // The plugin's message (role, order, missing fields) comes through as e.message.
      // An open dialog stays open, so a typed comment is not lost.
      setError(e?.message ?? "Update failed.");
    } finally {
      setBusy(false);
    }
  };

  // FY26 UFRs keep the business process flow; show nothing.
  if (legacy) return <></>;

  const shell = (child: React.ReactNode): React.ReactElement => (
    <FluentProvider theme={checkbookTheme} style={{ width: "100%" }}>
      <PortalRootContext.Provider value={portalRoot}>
        <div className={styles.root}>{child}</div>
        <ModalRoot rootRef={setPortalRoot} />
      </PortalRootContext.Provider>
    </FluentProvider>
  );

  if (loading) return shell(<Spinner size="tiny" label="Loading UFR status..." />);
  if (!view) {
    return shell(
      error ? <Banner kind="error">{error}</Banner> : <Text>Save the UFR first to see the approval process.</Text>
    );
  }

  const { steps, current, completed, denied, returnAction } = view;
  const last = steps.length - 1;
  const step = steps[current];
  const hasAny = (roles: string[]): boolean => roles.some((r) => userRoles.has(r));
  const canAct = hasAny(step.roles);

  const iconFor = (i: number): React.ReactElement => {
    if (i === last && (completed || denied || i > current)) return <IconFlag />;
    if (denied || i > current) return <IconFuture />;
    return i === current ? <IconCurrent /> : <IconCheck />;
  };
  const chevronClass = (i: number): string =>
    mergeClasses(
      styles.chevron,
      i === 0 && styles.chevronFirst,
      i === last && styles.chevronLast,
      !denied && (i < current || (completed && i === last)) && styles.chevronPast,
      !denied && !completed && i === current && styles.chevronCurrent
    );

  const stepper = (
    <div className={styles.chevronRow}>
      {steps.map((s, i) => (
        <div key={s.label} aria-current={!denied && i === current ? "step" : undefined} className={chevronClass(i)}>
          {iconFor(i)}
          <Text weight="semibold">{s.label}</Text>
        </div>
      ))}
    </div>
  );

  const ask = (next: Pending): void => {
    setError(null);
    setComment("");
    setPending({ ...next, comment: next.comment && hasAny(next.comment.roles) ? next.comment : undefined });
  };
  const choose = (c: Choice): void => {
    if (c.confirm || c.comment)
      ask({ label: c.label, text: c.confirm, patch: c.patch, destructive: !!c.confirm, comment: c.comment });
    else void save(c.patch);
  };
  const askReturn = (r: ReturnAction): void =>
    ask({ label: r.label, text: r.confirm, patch: r.patch, destructive: false, comment: r.comment });
  /** An empty comment is saved as blank, so an older one does not stay behind. */
  const confirmPending = (p: Pending): void =>
    void save(p.comment ? { ...p.patch, [p.comment.column]: comment.trim() || null } : p.patch);

  const toneClass = {
    go: buttons.approveGreen,
    internal: buttons.approve,
    unfunded: buttons.unfunded,
    unfundedStop: buttons.deny,
    stop: buttons.deny,
    concur: buttons.unfunded,
    neutral: buttons.neutral,
  };
  const toneIcon = {
    go: <BadgeCheckIcon />,
    internal: <DollarIcon />,
    unfunded: <DollarNoIcon />,
    unfundedStop: <DollarNoIcon />,
    stop: <CloseIcon />,
    concur: <MinusCircleIcon />,
    neutral: undefined,
  };
  const showReturn = returnAction !== null && !denied && hasAny(returnAction.roles);

  return shell(
    <>
      {denied ? (
        <OutcomeStage outcome="denied" denialReason={view.narrative}>
          {stepper}
        </OutcomeStage>
      ) : (
        stepper
      )}

      {!denied && (!completed || showReturn || view.outcomeLabel) && (
        <div className={styles.actionsRow}>
          {(completed ? [] : step.choices).map((c) => (
            <Button
              key={c.label}
              appearance="subtle"
              className={mergeClasses(toneClass[c.tone], tint)}
              icon={toneIcon[c.tone]}
              disabled={busy || isDisabled || !canAct}
              onClick={() => choose(c)}
            >
              {c.label}
            </Button>
          ))}
          {completed && view.outcomeLabel && <Text>Outcome: {view.outcomeLabel}</Text>}
          {showReturn && returnAction && (
            <Button
              appearance="subtle"
              className={mergeClasses(buttons.gray, tint, styles.returnButton)}
              icon={<ReturnIcon />}
              disabled={busy || isDisabled}
              onClick={() => askReturn(returnAction)}
            >
              {returnAction.label}
            </Button>
          )}
        </div>
      )}

      {view.comment && (
        <Banner kind="info" title={`Comment from ${view.comment.from}`}>
          <span className={styles.comment}>{view.comment.text}</span>
        </Banner>
      )}

      {!denied && !completed && (!canAct || step.hint) && (
        <Banner kind="info">{canAct ? step.hint : step.who}</Banner>
      )}

      {error && !pending && (
        <Banner kind="error" title="Update blocked">
          {error}
        </Banner>
      )}

      <Dialog
        open={pending !== null}
        onOpenChange={(_, data) => {
          // No dismissing (Esc, backdrop) while the decision is saving.
          if (!busy && !data.open) setPending(null);
        }}
      >
        <DialogSurface
          className={modal.surface}
          backdrop={{ className: modal.backdrop }}
          mountNode={portalRoot ?? undefined}
        >
          <DialogBody className={pending?.comment && modal.tallBody}>
            <DialogTitle className={modal.title}>{pending?.comment?.title ?? pending?.label}</DialogTitle>
            <DialogContent className={modal.content}>
              {pending?.text && <span>{pending.text}</span>}
              {pending?.comment && (
                <Textarea
                  appearance="outline"
                  className={modal.input}
                  resize="none"
                  maxLength={COMMENT_MAX}
                  placeholder={pending.comment.required ? "Required" : "Optional"}
                  aria-required={pending.comment.required}
                  aria-label={pending.comment.title}
                  value={comment}
                  disabled={busy}
                  onChange={(_, data) => setComment(data.value)}
                />
              )}
              {error && pending && (
                <Banner kind="error" title="Update blocked">
                  {error}
                </Banner>
              )}
            </DialogContent>
            <DialogActions className={modal.actions}>
              <Button
                appearance="secondary"
                className={borderedClass(buttons)}
                disabled={busy}
                onClick={() => setPending(null)}
              >
                Cancel
              </Button>
              <Button
                appearance="primary"
                className={pending?.destructive ? buttons.confirmDeny : undefined}
                icon={pending?.destructive ? <CloseIcon /> : undefined}
                disabled={busy || (!!pending?.comment?.required && comment.trim() === "")}
                onClick={() => pending && confirmPending(pending)}
              >
                {pending?.label}
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </>
  );
};
