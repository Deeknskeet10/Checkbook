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
  Textarea,
  Dialog,
  DialogTrigger,
  DialogSurface,
  DialogBody,
  DialogTitle,
  DialogActions,
  DialogContent,
} from "@fluentui/react-components";
import { BadgeCheckIcon, Banner, BRAND, BRAND_DARK, BRAND_LIGHT, checkbookTheme, CloseIcon, Outcome, OutcomeStage, useButtonStyles } from "./ui";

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

export interface TurnInApprovalProcessProps {
  webAPI: WebApi;
  userSettings: UserSettings;
  entityId: string;
  entityName: string;
  isDisabled: boolean;
  width: number;
}

const TURNIN_ENTITY = "book_turnin";
const STATE_APPROVED = "book_stateapproved";
const BE_APPROVED = "book_beapproved";
const REQUIRES_BE = "book_requiresbeapproval";
// FY27+ National chain stages — global book_approval choice (same as Realignment).
const RI_DECISION = "book_ridecision";
const CSOR_DECISION = "book_csordecision";
// book_approval option values: mirror Plugins/Constants/OptionSetValues.cs::RealignmentBEDecisionValues.
const APPROVED_VALUE = 0;
const DENIED_VALUE = 1;
// Fired on window by the TurnInBuilder control after it saves the Turn-In Items.
const ITEMS_SAVED_EVENT = "book:turnin-items-saved";

// Role gates — mirror TurnInValidator.EnforceApprovalRoles. UX only; the plugin
// remains the authoritative check.
const STATE_ROLES = [
  "Book - State Approver",
  "Book - State Administrator",
  "Book - Checkbook Administrator",
];
const NPM_ROLES = ["Book - NPM", "Book - Checkbook Administrator"];
const RI_ROLES = ["Book - Resource Integrator", "Book - Checkbook Administrator"];
const CSOR_ROLES = ["Book - CSOR", "Book - Checkbook Administrator"];
const BE_ROLES = ["Book - Budget Executor", "Book - Checkbook Administrator"];

const FISCAL_YEAR = "book_fiscalyear";
// FY27+: every Turn-In ends in BE Approval (shown even when book_requiresbeapproval is false),
// and a Deny is final: status = Denied, State / NPM submission cleared (the signal
// TurnInDeactivator keys on) and the record is deactivated and kept for record keeping.
const FIRST_FY27 = 2027;
const TURNIN_STATUS = "book_turninstatus";
const DENIAL_REASON = "book_denialreason";
// book_turninstatus: Pending 0 / Awaiting BE Approval 1 / Approved 2 / Denied 3.
const TURNIN_STATUS_DENIED = 3;
const ORIGIN = "book_origin";
const ORIGIN_SWEEP = 1;
const TURNIN_ITEM_ENTITY = "book_turninitems";
const STATECODE_ACTIVE = 0;
// Text + date columns stamped on every approve / deny click, in the same save as the
// decision, so flows and views can filter on the step without re-deriving the chain.
const APPROVAL_STATUS = "book_approvalstatus";
const APPROVAL_STATUS_UPDATED_ON = "book_approvalstatusupdatedon";

type Stage = "state" | "npm" | "ri" | "csor" | "be" | "done";

/**
 * Approval chain, picked from the Turn-In type (TurnInBuilder) and fiscal year:
 *   • state    — FY27+ Prioritization (State):          State Submission → BE Approval → Completed
 *   • national — FY27+ TARC Requirement (NPM), RF-only: NPM Submission → RI Approval → CSOR Approval → BE Approval → Completed
 *   • legacy   — FY26 and earlier:                      State Approval → (BE Approval when required) → Approved
 * Mirrors TurnInValidator's rfLevel test: FY27+, at least one line, every line without a Prioritization.
 */
type Chain = "state" | "national" | "legacy";

interface TurnInRecord {
  chain: Chain;
  stateApproved: boolean;
  beApproved: boolean;
  requiresBEApproval: boolean;
  riApproved: boolean;
  csorApproved: boolean;
  /** book_turninstatus = Denied — final; the Turn-In is kept for record keeping only. */
  denied: boolean;
  denialReason: string | null;
  /**
   * Has at least one active line with a Prioritization or Requirement Funding. Sweep
   * Turn-Ins are approved with zero lines (AFP-only path), so they always count as built.
   */
  built: boolean;
}

interface StageDef {
  key: Stage;
  label: string;
}

const useStyles = makeStyles({
  // Design Documentation §6 editable field (#f7f7f7 rest; white + #b2c3f4 border on hover).
  editable: {
    backgroundColor: "#f7f7f7",
    ...shorthands.border("2px", "solid", "transparent"),
    ":hover": {
      backgroundColor: "#fff",
      ...shorthands.borderColor("#b2c3f4 !important"),
    },
  },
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
  reasonBlock: {
    display: "flex",
    flexDirection: "column",
    ...shorthands.gap("8px"),
    width: "100%",
  },
});

function stagesOf(rec: TurnInRecord): StageDef[] {
  if (rec.chain === "national") {
    return [
      { key: "npm", label: "NPM Submission" },
      { key: "ri", label: "RI Approval" },
      { key: "csor", label: "CSOR Approval" },
      { key: "be", label: "BE Approval" },
      { key: "done", label: "Completed" },
    ];
  }
  if (rec.chain === "state") {
    return [
      { key: "state", label: "State Submission" },
      { key: "be", label: "BE Approval" },
      { key: "done", label: "Completed" },
    ];
  }
  // FY26 and earlier keep the previous chain: BE only when the Turn-In requires it.
  return [
    { key: "state", label: "State Approval" },
    ...(rec.requiresBEApproval ? [{ key: "be" as Stage, label: "BE Approval" }] : []),
    { key: "done", label: "Approved" },
  ];
}

/** First stage still waiting for a decision. */
function currentOf(rec: TurnInRecord): Stage {
  if (rec.chain === "national") {
    if (!rec.stateApproved) return "npm";
    if (!rec.riApproved) return "ri";
    if (!rec.csorApproved) return "csor";
    if (!rec.beApproved) return "be";
    return "done";
  }
  if (!rec.stateApproved) return "state";
  if ((rec.chain === "state" || rec.requiresBEApproval) && !rec.beApproved) return "be";
  return "done";
}

/** Text written to book_approvalstatus for a record in this state. */
function approvalStatusOf(rec: TurnInRecord): string {
  if (rec.denied) return "Denied";
  switch (currentOf(rec)) {
    case "state":
      return rec.chain === "legacy" ? "Awaiting State Approval" : "Awaiting State Submission";
    case "npm":
      return "Awaiting NPM Submission";
    case "ri":
      return "Awaiting RI Approval";
    case "csor":
      return "Awaiting CSOR Approval";
    case "be":
      return "Awaiting BE Approval";
    default:
      return "Approved";
  }
}

export const TurnInApprovalProcessApp: React.FC<TurnInApprovalProcessProps> = ({
  webAPI,
  userSettings,
  entityId,
  entityName,
  isDisabled,
}) => {
  const styles = useStyles();
  const buttons = useButtonStyles();
  const tint = buttons.coloredHover;
  const [record, setRecord] = React.useState<TurnInRecord | null>(null);
  const [userRoles, setUserRoles] = React.useState<Set<string>>(new Set());
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [denyReason, setDenyReason] = React.useState("");
  const [denyOpen, setDenyOpen] = React.useState(false);
  const cleanId = React.useMemo(
    () => (entityId || "").replace(/[{}]/g, ""),
    [entityId]
  );

  const reload = React.useCallback(async () => {
    if (!cleanId) {
      setLoading(false);
      return;
    }
    try {
      const [rec, lines] = await Promise.all([
        webAPI.retrieveRecord(
          entityName || TURNIN_ENTITY,
          cleanId,
          `?$select=${STATE_APPROVED},${BE_APPROVED},${REQUIRES_BE},${RI_DECISION},${CSOR_DECISION},${FISCAL_YEAR},${ORIGIN},${TURNIN_STATUS},${DENIAL_REASON}`
        ),
        webAPI.retrieveMultipleRecords(
          TURNIN_ITEM_ENTITY,
          "?$select=_book_prioritization_value,_book_requirementfunding_value" +
            `&$filter=_book_turnin_value eq ${cleanId} and statecode eq ${STATECODE_ACTIVE}` +
            " and (_book_prioritization_value ne null or _book_requirementfunding_value ne null)"
        ),
      ]);
      const fyRaw: unknown = rec[FISCAL_YEAR];
      const fy = typeof fyRaw === "number" ? fyRaw : 0;
      const sweep = rec[ORIGIN] === ORIGIN_SWEEP;
      const hasLines = lines.entities.length > 0;
      const allRfOnly = hasLines && lines.entities.every((l) => !l._book_prioritization_value);
      const chain: Chain =
        fy < FIRST_FY27 ? "legacy" : !sweep && allRfOnly ? "national" : "state";
      setRecord({
        chain,
        stateApproved: !!rec[STATE_APPROVED],
        beApproved: !!rec[BE_APPROVED],
        requiresBEApproval: !!rec[REQUIRES_BE],
        riApproved: rec[RI_DECISION] === APPROVED_VALUE,
        csorApproved: rec[CSOR_DECISION] === APPROVED_VALUE,
        denied: rec[TURNIN_STATUS] === TURNIN_STATUS_DENIED,
        denialReason:
          typeof rec[DENIAL_REASON] === "string" && rec[DENIAL_REASON] !== "" ? rec[DENIAL_REASON] : null,
        built: sweep || hasLines,
      });
    } catch (e: any) {
      setError(e?.message ?? "Failed to load Turn-In record.");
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

  // The TurnInBuilder (a separate control on the same form) fires this after saving
  // items — the chain (State / National) depends on them, so re-read the record.
  React.useEffect(() => {
    const onSaved = (): void => void reload();
    window.addEventListener(ITEMS_SAVED_EVENT, onSaved);
    return () => window.removeEventListener(ITEMS_SAVED_EVENT, onSaved);
  }, [reload]);

  const hasAny = React.useCallback(
    (roles: string[]) => roles.some((r) => userRoles.has(r)),
    [userRoles]
  );

  /**
   * Saves the decision together with the Approval Status it leads to and the time of
   * the click — one write, so a plugin rejection rolls back the status too.
   * Returns true when the save went through.
   */
  const updateFields = async (patch: Record<string, unknown>, approvalStatus: string): Promise<boolean> => {
    if (!cleanId) return false;
    setBusy(true);
    setError(null);
    try {
      await webAPI.updateRecord(entityName || TURNIN_ENTITY, cleanId, {
        ...patch,
        [APPROVAL_STATUS]: approvalStatus,
        [APPROVAL_STATUS_UPDATED_ON]: new Date().toISOString(),
      });
      await reload();
      return true;
    } catch (e: any) {
      // The plugin's InvalidPluginExecutionException message shows up as
      // e.message here — surface it so the user knows what went wrong.
      setError(e?.message ?? "Update failed.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const shell = (child: React.ReactNode): React.ReactElement => (
    <FluentProvider theme={checkbookTheme} style={{ width: "100%" }}>
      <div className={styles.root}>{child}</div>
    </FluentProvider>
  );

  if (loading) return shell(<Spinner size="tiny" label="Loading Turn-In status..." />);
  if (!record) return shell(<Text>Save the Turn-In first to see the approval process.</Text>);

  const stages = stagesOf(record);
  const current = currentOf(record);
  const done = current === "done";
  // FY27+ with no saved lines: the chain (State / National) is not known yet.
  if (!record.built && !done && !record.denied && record.chain !== "legacy") {
    return shell(<Text>Add and save the Turn-In lines below to see the approval path.</Text>);
  }
  const notBuilt = !record.built && !done;
  const isFy27 = record.chain !== "legacy";

  // Approved and Denied are final: every step goes inactive under the outcome overlay.
  const outcome: Outcome | null = record.denied ? "denied" : done ? "approved" : null;

  const flagFor = (key: Stage): boolean => {
    if (key === "state" || key === "npm") return record.stateApproved;
    if (key === "ri") return record.riApproved;
    if (key === "csor") return record.csorApproved;
    if (key === "be") return record.beApproved;
    return done;
  };
  const isCurrent = (key: Stage): boolean => !outcome && key === current;
  const chevronClass = (key: Stage, i: number): string =>
    mergeClasses(
      styles.chevron,
      i === 0 && styles.chevronFirst,
      i === stages.length - 1 && styles.chevronLast,
      isCurrent(key) ? styles.chevronCurrent : !outcome && flagFor(key) && styles.chevronPast
    );
  const iconFor = (key: Stage): React.ReactElement => {
    // The final step is always the solid flag (it is never "current": reaching it
    // is the Approved outcome, which greys the whole stepper).
    if (key === "done") return <IconFlag />;
    if (isCurrent(key)) return <IconCurrent />;
    if (!outcome && flagFor(key)) return <IconCheck />;
    return <IconFuture />;
  };

  // One approve button per stage: label, field to write, the same change on the
  // loaded record (to work out the Approval Status it leads to) and who may press it.
  const action: Record<
    Exclude<Stage, "done">,
    { label: string; patch: Record<string, unknown>; next: Partial<TurnInRecord>; roles: string[]; who: string }
  > = {
    state: {
      label: isFy27 ? "State Submit" : "State Approve",
      patch: { [STATE_APPROVED]: true },
      next: { stateApproved: true },
      roles: STATE_ROLES,
      who: `Only State Approvers, State Administrators, or Checkbook Administrators can ${isFy27 ? "submit" : "approve"} for the State.`,
    },
    npm: {
      label: "NPM Submit",
      patch: { [STATE_APPROVED]: true },
      next: { stateApproved: true },
      roles: NPM_ROLES,
      who: "Only NPMs or Checkbook Administrators can submit a National Turn-In.",
    },
    ri: {
      label: "RI Approve",
      patch: { [RI_DECISION]: APPROVED_VALUE },
      next: { riApproved: true },
      roles: RI_ROLES,
      who: "Only Resource Integrators or Checkbook Administrators can approve RI.",
    },
    csor: {
      label: "CSOR Approve",
      patch: { [CSOR_DECISION]: APPROVED_VALUE },
      next: { csorApproved: true },
      roles: CSOR_ROLES,
      who: "Only CSOR users or Checkbook Administrators can approve CSOR.",
    },
    be: {
      label: "BE Approve",
      patch: { [BE_APPROVED]: true },
      next: { beApproved: true },
      roles: BE_ROLES,
      who: "Only Budget Executors or Checkbook Administrators can approve BE.",
    },
  };
  const active = done ? null : action[current];
  const canApprove = !!active && hasAny(active.roles);

  // Deny is offered once the Turn-In is submitted: on the RI / CSOR / BE stages, by
  // whoever may decide that stage. Pre-FY27 the State returns it from the BE stage.
  const canDeny =
    current === "ri" || current === "csor" || current === "be"
      ? isFy27
        ? canApprove
        : hasAny(STATE_ROLES)
      : false;

  // Clearing book_stateapproved is the denial signal TurnInDeactivator keys on (it deactivates
  // the record and stamps Denied). FY27+ also stamps Denied here, and on the RI / CSOR stage
  // records that stage's decision (TurnInValidator stamps the By / On columns).
  // Every FY ends as Denied: TurnInDeactivator deactivates the record and stamps Denied.
  const doDeny = async () => {
    const saved = await updateFields(
      {
        [STATE_APPROVED]: false,
        ...(isFy27 ? { [TURNIN_STATUS]: TURNIN_STATUS_DENIED } : {}),
        ...(current === "ri" ? { [RI_DECISION]: DENIED_VALUE } : {}),
        ...(current === "csor" ? { [CSOR_DECISION]: DENIED_VALUE } : {}),
        [DENIAL_REASON]: denyReason.trim() || null,
      },
      "Denied"
    );
    // On failure the error banner shows; keep the typed reason for the next try.
    if (saved) setDenyReason("");
    setDenyOpen(false);
  };

  const stepper = (
    <div className={styles.chevronRow}>
      {stages.map((s, i) => (
        <div
          key={s.key}
          aria-current={isCurrent(s.key) ? "step" : undefined}
          className={chevronClass(s.key, i)}
        >
          {iconFor(s.key)}
          <Text weight="semibold">{s.label}</Text>
        </div>
      ))}
    </div>
  );

  return (
    <FluentProvider theme={checkbookTheme} style={{ width: "100%" }}>
      <div className={styles.root}>
        {outcome ? (
          <OutcomeStage outcome={outcome} denialReason={record.denialReason}>
            {stepper}
          </OutcomeStage>
        ) : (
          stepper
        )}

        {!outcome && active && (
          <div className={styles.actionsRow}>
            <Button
              appearance="subtle"
              className={mergeClasses(buttons.approveGreen, tint)}
              icon={<BadgeCheckIcon />}
              disabled={busy || isDisabled || notBuilt || !canApprove}
              onClick={() => void updateFields(active.patch, approvalStatusOf({ ...record, ...active.next }))}
            >
              {active.label}
            </Button>

            {(current === "ri" || current === "csor" || current === "be") && (
              <Dialog
                open={denyOpen}
                onOpenChange={(_, data) => {
                  // No dismissing (Esc, backdrop) while the denial is saving.
                  if (!busy) setDenyOpen(data.open);
                }}
              >
                <DialogTrigger disableButtonEnhancement>
                  <Button
                    appearance="subtle"
                    className={mergeClasses(buttons.deny, tint)}
                    icon={<CloseIcon />}
                    disabled={busy || isDisabled || !canDeny}
                  >
                    {isFy27 ? "Deny" : "Deny (return to State)"}
                  </Button>
                </DialogTrigger>
                <DialogSurface>
                  <DialogBody>
                    <DialogTitle>Deny Turn-In</DialogTitle>
                    <DialogContent>
                      <div className={styles.reasonBlock}>
                        <Text>
                          {isFy27
                            ? "Denial closes this Turn-In. The reason is recorded on the record. Create a new Turn-In to resubmit."
                            : "Denial returns this Turn-In to State approval. The reason is recorded on the record."}
                        </Text>
                        <Textarea
                          appearance="filled-lighter"
                          className={styles.editable}
                          aria-label="Reason for denial"
                          value={denyReason}
                          onChange={(_, data) => setDenyReason(data.value)}
                          placeholder="Reason for denial (optional but recommended)"
                          rows={4}
                        />
                      </div>
                    </DialogContent>
                    <DialogActions>
                      <DialogTrigger disableButtonEnhancement>
                        <Button appearance="subtle" className={mergeClasses(buttons.neutral, tint)} disabled={busy}>
                          Cancel
                        </Button>
                      </DialogTrigger>
                      <Button
                        appearance="primary"
                        className={buttons.confirmDeny}
                        icon={<CloseIcon />}
                        disabled={busy}
                        onClick={() => void doDeny()}
                      >
                        Confirm denial
                      </Button>
                    </DialogActions>
                  </DialogBody>
                </DialogSurface>
              </Dialog>
            )}

            {!canApprove && <Text className={styles.helper}>{active.who}</Text>}
          </div>
        )}

        {notBuilt && !outcome && (
          <Banner kind="info">Please complete building the Turn-In before approving.</Banner>
        )}

        {error && (
          <Banner kind="error" title="Update blocked">
            {error}
          </Banner>
        )}
      </div>
    </FluentProvider>
  );
};
