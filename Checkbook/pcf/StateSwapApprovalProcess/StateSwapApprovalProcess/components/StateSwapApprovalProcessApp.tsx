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
  DialogTitle,
  DialogBody,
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

export interface StateSwapApprovalProcessProps {
  webAPI: WebApi;
  userSettings: UserSettings;
  entityId: string;
  entityName: string;
  isDisabled: boolean;
  width: number;
}

const SWAP_ENTITY = "book_stateswap";
const STATE_A_APPROVED = "book_stateaapproved";
const STATE_B_APPROVED = "book_statebapproved";
const BE_APPROVED = "book_beapproved";
const DENIED = "book_denied";
const DENIAL_REASON = "book_denialreason";
const IS_BALANCED = "book_isbalanced";
// Set by SwapRollupPlugin: a part lands on a different SAG than it is sent from.
const CROSS_SAG = "book_crosssag";
const FISCAL_YEAR = "book_newfiscalyear";
// FY26 and earlier always go to BE (FiscalYearHelper.IsLegacyFiscalYear).
const LAST_LEGACY_FY = 26;
const STATE_A_VALUE = "_book_statea_value";
const STATE_B_VALUE = "_book_stateb_value";
const STATE_ENTITY = "book_state";
const STATE_BU_VALUE = "_owningbusinessunit_value";
const USER_ENTITY = "systemuser";
const USER_BU_VALUE = "_businessunitid_value";

// Role gate — mirrors SwapValidator.EnforceApprovalRoles. UX only; the
// plugin remains the authoritative check. Not scoped to a specific state's
// BU here — see the Slice-3 note about future state-scoping hardening.
const STATE_ROLES = [
  "Book - State Approver",
  "Book - State Administrator",
  "Book - Checkbook Administrator",
];
const BE_ROLES = ["Book - Budget Executor", "Book - Checkbook Administrator"];
const DENY_ROLES = [
  "Book - State Approver",
  "Book - State Administrator",
  "Book - Budget Executor",
  "Book - Checkbook Administrator",
];

type Stage = "stateA" | "stateB" | "be" | "done";

interface SwapRecord {
  stateAApproved: boolean;
  stateBApproved: boolean;
  beApproved: boolean;
  denied: boolean;
  denialReason: string | null;
  isBalanced: boolean;
  // BE approval follows the two state approvals only when the swap crosses SAG (or is
  // FY26). Otherwise the second state approval posts it. SwapApprovalPlugin decides
  // this again on the server, so the stepper can't skip BE on a swap that needs it.
  needsBE: boolean;
  // BU of each state's owning business unit. Compared to the caller's BU to
  // gate per-state approval (mirrors StateScopeHelper.IsUserInStateBU on the
  // plugin side). Null when the swap doesn't have that state set yet.
  stateABUId: string | null;
  stateBBUId: string | null;
  // Lookup display names ("Maryland"), used to label the stepper. Null when unset.
  stateAName: string | null;
  stateBName: string | null;
}

const FORMATTED = "@OData.Community.Display.V1.FormattedValue";
// Text + date columns stamped on every approve / deny / return-to-editing click, in the
// same save as the decision, so flows and views can filter on the step.
const APPROVAL_STATUS = "book_approvalstatus";
const APPROVAL_STATUS_UPDATED_ON = "book_approvalstatusupdatedon";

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

async function resolveStateBU(
  webAPI: WebApi,
  stateId: string
): Promise<string | null> {
  try {
    const s = await webAPI.retrieveRecord(
      STATE_ENTITY,
      stateId.replace(/[{}]/g, ""),
      `?$select=${STATE_BU_VALUE}`
    );
    return (s[STATE_BU_VALUE] as string | null) ?? null;
  } catch {
    return null;
  }
}

/**
 * Current stage is the first uncompleted stage in [stateA, stateB, be] (be only when the
 * swap needs BE approval).
 * Completed chevrons are light blue, the current one is brand blue, later
 * ones are gray. Because either state can approve first, a stateB-first flow
 * shows chevron B as past while chevron A is current — which reads as "State
 * A is still outstanding," matching intent.
 */
function stageOf(rec: SwapRecord): Stage {
  if (!rec.stateAApproved) return "stateA";
  if (!rec.stateBApproved) return "stateB";
  if (rec.needsBE && !rec.beApproved) return "be";
  return "done";
}

/** Text written to book_approvalstatus for a record in this state (state names as on the stepper). */
function approvalStatusOf(rec: SwapRecord): string {
  if (rec.denied) return "Denied";
  switch (stageOf(rec)) {
    case "stateA":
      return `Awaiting ${rec.stateAName ?? "State A"} Approval`;
    case "stateB":
      return `Awaiting ${rec.stateBName ?? "State B"} Approval`;
    case "be":
      return "Awaiting BE Approval";
    default:
      return "Approved";
  }
}

export const StateSwapApprovalProcessApp: React.FC<StateSwapApprovalProcessProps> = ({
  webAPI,
  userSettings,
  entityId,
  entityName,
  isDisabled,
}) => {
  const styles = useStyles();
  const buttons = useButtonStyles();
  const tint = buttons.coloredHover;
  const [record, setRecord] = React.useState<SwapRecord | null>(null);
  const [userRoles, setUserRoles] = React.useState<Set<string>>(new Set());
  const [userBUId, setUserBUId] = React.useState<string | null>(null);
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
      const rec = await webAPI.retrieveRecord(
        entityName || SWAP_ENTITY,
        cleanId,
        `?$select=${STATE_A_APPROVED},${STATE_B_APPROVED},${BE_APPROVED},${DENIED},${DENIAL_REASON},${IS_BALANCED},${CROSS_SAG},${FISCAL_YEAR},${STATE_A_VALUE},${STATE_B_VALUE}`
      );

      // Resolve each state's owning BU in parallel — needed for the per-state
      // approval gate. States might be missing on a freshly-drafted swap.
      const stateAId = rec[STATE_A_VALUE] as string | null;
      const stateBId = rec[STATE_B_VALUE] as string | null;
      const [stateABU, stateBBU] = await Promise.all([
        stateAId ? resolveStateBU(webAPI, stateAId) : Promise.resolve(null),
        stateBId ? resolveStateBU(webAPI, stateBId) : Promise.resolve(null),
      ]);

      setRecord({
        stateAApproved: !!rec[STATE_A_APPROVED],
        stateBApproved: !!rec[STATE_B_APPROVED],
        beApproved: !!rec[BE_APPROVED],
        denied: !!rec[DENIED],
        denialReason: (rec[DENIAL_REASON] as string | null) ?? null,
        isBalanced: !!rec[IS_BALANCED],
        needsBE: !!rec[CROSS_SAG] || rec[FISCAL_YEAR] == null || Number(rec[FISCAL_YEAR]) % 100 <= LAST_LEGACY_FY,
        stateABUId: stateABU,
        stateBBUId: stateBBU,
        stateAName: (rec[STATE_A_VALUE + FORMATTED] as string | undefined) ?? null,
        stateBName: (rec[STATE_B_VALUE + FORMATTED] as string | undefined) ?? null,
      });
    } catch (e: any) {
      setError(e?.message ?? "Failed to load State Swap record.");
    } finally {
      setLoading(false);
    }
  }, [cleanId, entityName, webAPI]);

  const loadRoles = React.useCallback(async () => {
    const userId = (userSettings.userId || "").replace(/[{}]/g, "");
    if (!userId) return;
    try {
      // Fetch roles + the caller's business unit in parallel — the BU is what
      // gates per-state approval alongside the role check. Role query mirrors
      // UserRoleHelper: direct assignments (systemuserroles_association) OR
      // team-derived roles (teamroles_association → teammembership_association).
      const roleFilter =
        `systemuserroles_association/any(o:o/systemuserid eq ${userId})` +
        ` or teamroles_association/any(t:t/teammembership_association/any(m:m/systemuserid eq ${userId}))`;
      const [rolesResp, user] = await Promise.all([
        webAPI.retrieveMultipleRecords(
          "role",
          `?$select=name&$filter=${roleFilter}`
        ),
        webAPI.retrieveRecord(USER_ENTITY, userId, `?$select=${USER_BU_VALUE}`),
      ]);
      const names = new Set<string>();
      for (const r of rolesResp.entities) {
        if (r.name) names.add(r.name as string);
      }
      setUserRoles(names);
      setUserBUId((user[USER_BU_VALUE] as string | null) ?? null);
    } catch {
      setUserRoles(new Set());
      setUserBUId(null);
    }
  }, [userSettings.userId, webAPI]);

  React.useEffect(() => {
    void reload();
    void loadRoles();
  }, [reload, loadRoles]);

  // The SwapBuilder (a separate control on the form) fires this after saving legs, so
  // readiness (book_isbalanced, set by SwapRollupPlugin) is re-read without a refresh.
  React.useEffect(() => {
    const onSaved = (): void => void reload();
    window.addEventListener("book:swap-items-saved", onSaved);
    return () => window.removeEventListener("book:swap-items-saved", onSaved);
  }, [reload]);

  const isCheckbookAdmin = React.useMemo(
    () => userRoles.has("Book - Checkbook Administrator"),
    [userRoles]
  );
  const hasStateRole = React.useMemo(
    () => STATE_ROLES.some((r) => userRoles.has(r)),
    [userRoles]
  );
  const sameBU = React.useCallback(
    (stateBUId: string | null) => {
      if (isCheckbookAdmin) return true;
      if (!stateBUId || !userBUId) return false;
      return stateBUId.replace(/[{}]/g, "").toLowerCase()
        === userBUId.replace(/[{}]/g, "").toLowerCase();
    },
    [isCheckbookAdmin, userBUId]
  );
  const canApproveStateA = React.useMemo(
    () => hasStateRole && sameBU(record?.stateABUId ?? null),
    [hasStateRole, sameBU, record?.stateABUId]
  );
  const canApproveStateB = React.useMemo(
    () => hasStateRole && sameBU(record?.stateBBUId ?? null),
    [hasStateRole, sameBU, record?.stateBBUId]
  );
  const canApproveBE = React.useMemo(
    () => BE_ROLES.some((r) => userRoles.has(r)),
    [userRoles]
  );
  const canDeny = React.useMemo(
    () => DENY_ROLES.some((r) => userRoles.has(r)),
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
      await webAPI.updateRecord(entityName || SWAP_ENTITY, cleanId, {
        ...patch,
        [APPROVAL_STATUS]: approvalStatus,
        [APPROVAL_STATUS_UPDATED_ON]: new Date().toISOString(),
      });
      await reload();
      return true;
    } catch (e: any) {
      // Plugin InvalidPluginExecutionException messages show up here.
      setError(e?.message ?? "Update failed.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const doDeny = async () => {
    const saved = await updateFields(
      {
        [DENIED]: true,
        [DENIAL_REASON]: denyReason.trim() || null,
      },
      "Denied"
    );
    // On failure the error banner shows; keep the typed reason for the next try.
    if (saved) setDenyReason("");
    setDenyOpen(false);
  };

  const doAcknowledgeDenial = async () => {
    // Explicit "return to editing" action — clears the flag without waiting
    // for another field change. SwapDenialPlugin Case B would also clear this
    // on any next save. The denial already reset the approval flags (Case A),
    // so the loaded record is back at the first state approval.
    if (!record) return;
    await updateFields({ [DENIED]: false }, approvalStatusOf({ ...record, denied: false }));
  };

  /** Approves: saves the decision with the Approval Status the change leads to. */
  const approve = (patch: Record<string, unknown>, next: Partial<SwapRecord>): void => {
    if (!record) return;
    void updateFields(patch, approvalStatusOf({ ...record, ...next }));
  };

  if (loading) {
    return (
      <FluentProvider theme={checkbookTheme} style={{ width: "100%" }}>
        <div className={styles.root}>
          <Spinner size="tiny" label="Loading State Swap status..." />
        </div>
      </FluentProvider>
    );
  }

  if (!record) {
    return (
      <FluentProvider theme={checkbookTheme} style={{ width: "100%" }}>
        <div className={styles.root}>
          <Text>Save the State Swap first to see the approval process.</Text>
        </div>
      </FluentProvider>
    );
  }

  const current = stageOf(record);
  const nameA = record.stateAName ?? "State A";
  const nameB = record.stateBName ?? "State B";
  const stages: { key: Stage; label: string }[] = [
    // "Maryland Approval" — falls back to "State A" if the lookup has no name.
    { key: "stateA", label: `${nameA} Approval` },
    { key: "stateB", label: `${nameB} Approval` },
    // Only a swap that crosses SAG (or an FY26 swap) goes to BE.
    ...(record.needsBE ? [{ key: "be" as Stage, label: "BE Approval" }] : []),
    { key: "done", label: "Completed" },
  ];
  // "Past" here means the flag is set, regardless of position — so a stateB-
  // first flow shows chevron B as completed while A is current. Kept explicit
  // rather than using a currentIdx-based comparison.
  const flagFor = (key: Stage): boolean => {
    if (key === "stateA") return record.stateAApproved;
    if (key === "stateB") return record.stateBApproved;
    if (key === "be") return record.beApproved;
    return record.stateAApproved && record.stateBApproved && (record.beApproved || !record.needsBE);
  };

  // Approved and Denied are final looks: every step goes inactive under the outcome overlay.
  const outcome: Outcome | null = record.denied
    ? "denied"
    : current === "done"
      ? "approved"
      : null;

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

  // book_isbalanced is "ready to approve" — at least one side sends something
  // AND every item has both Debit + Credit Prio set. The name is legacy; the
  // equal-totals and both-sides-contribute rules were both retired (states may
  // trade unevenly, or one-way — a pure transfer both states approve).
  const notReady = !record.isBalanced;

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
          <OutcomeStage
            outcome={outcome}
            denialReason={record.denialReason}
            action={{
              label: "Return to editing",
              disabled: busy || isDisabled,
              onClick: () => void doAcknowledgeDenial(),
            }}
          >
            {stepper}
          </OutcomeStage>
        ) : (
          stepper
        )}

        {!outcome && (
          <div className={styles.actionsRow}>
            {current === "stateA" && (
              <Button
                appearance="subtle"
                className={mergeClasses(buttons.approveGreen, tint)}
                icon={<BadgeCheckIcon />}
                disabled={busy || isDisabled || !canApproveStateA || notReady}
                onClick={() => approve({ [STATE_A_APPROVED]: true }, { stateAApproved: true })}
              >
                {nameA} Approve
              </Button>
            )}
            {current === "stateB" && (
              <Button
                appearance="subtle"
                className={mergeClasses(buttons.approveGreen, tint)}
                icon={<BadgeCheckIcon />}
                disabled={busy || isDisabled || !canApproveStateB || notReady}
                onClick={() => approve({ [STATE_B_APPROVED]: true }, { stateBApproved: true })}
              >
                {nameB} Approve
              </Button>
            )}
            {current === "be" && (
              <Button
                appearance="subtle"
                className={mergeClasses(buttons.approveGreen, tint)}
                icon={<BadgeCheckIcon />}
                disabled={busy || isDisabled || !canApproveBE || notReady}
                onClick={() => approve({ [BE_APPROVED]: true }, { beApproved: true })}
              >
                BE Approve
              </Button>
            )}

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
                  Deny
                </Button>
              </DialogTrigger>
              <DialogSurface>
                <DialogBody>
                  <DialogTitle>Deny State Swap</DialogTitle>
                  <DialogContent>
                    <div className={styles.reasonBlock}>
                      <Text>
                        Denial resets both state approvals so the drafter can
                        revise. The reason is preserved on the record until the
                        swap is re-approved.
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

            {current === "stateA" && !canApproveStateA && (
              <Text className={styles.helper}>
                {!hasStateRole
                  ? "Only State Approvers, State Administrators, or Checkbook Administrators can approve."
                  : `Only users in ${nameA}'s business unit can approve ${nameA}.`}
              </Text>
            )}
            {current === "stateB" && !canApproveStateB && (
              <Text className={styles.helper}>
                {!hasStateRole
                  ? "Only State Approvers, State Administrators, or Checkbook Administrators can approve."
                  : `Only users in ${nameB}'s business unit can approve ${nameB}.`}
              </Text>
            )}
            {current === "be" && !canApproveBE && (
              <Text className={styles.helper}>
                Only Budget Executors or Checkbook Administrators can approve BE.
              </Text>
            )}
          </div>
        )}

        {!outcome && notReady && (
          <Banner kind="info">
            State Swap is not ready to approve. Add at least one Swap Item, and every item must
            have both a Debit and a Credit Prioritization.
          </Banner>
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
