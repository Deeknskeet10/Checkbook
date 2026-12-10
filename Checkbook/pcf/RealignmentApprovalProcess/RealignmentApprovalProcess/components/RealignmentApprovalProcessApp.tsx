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

export interface RealignmentApprovalProcessProps {
  webAPI: WebApi;
  userSettings: UserSettings;
  entityId: string;
  /** Live record id from the form; used when entityId was empty at first render. */
  resolveEntityId: () => string;
  entityName: string;
  isDisabled: boolean;
  width: number;
}

const REALIGNMENT_ENTITY = "book_realignments";
const STATE_APPROVED = "book_newstateapproved";
const BE_DECISION = "book_bedecision";
// National (RF-to-RF) chain: RI Approval → CSOR Approval → (BE Approval when Fund/SAG differs).
// Mirrors RealignmentValidator.IsOprApprovalChain / FiscalYearHelper.IsLegacyFiscalYear
// (LOANameBuilder.LegacyGrainLastFy = 26). book_newfiscalyear is the goal_fiscalyear
// picklist whose option value is the year; book_fiscalyear is the formula fallback.
const NEW_FISCAL_YEAR = "book_newfiscalyear";
const FISCAL_YEAR = "book_fiscalyear";
const LEGACY_LAST_FY = 26;
const RI_DECISION = "book_ridecision";
const CSOR_DECISION = "book_csordecision";
// The NPM Concurrence banner is hidden for now (no dedicated NPM contacts to enforce it).
const SHOW_NPM_CONCURRENCE_BANNER = false;
const DENIAL_REASON = "book_denialreason";
const SAME_FUND_SAG = "book_samefundandsag";
// FY27 item-based realignments take their shape from the item rollup, not the
// legacy parent flag: book_allsamefundsag + the entry-mode choice (State/National).
const ALL_SAME_FUND_SAG = "book_allsamefundsag";
const ENTRY_MODE = "book_realignmententrymode";
const ENTRY_MODE_STATE = 0;
const DEBIT_LOA_VALUE = "_book_newdebitedloa_value";
const CREDIT_LOA_VALUE = "_book_newcreditedloa_value";
// RealignmentBuilder fires this on window after it saves items; the shape
// (entry mode + all-same-Fund/SAG rollup) only exists from that point on.
const ITEMS_SAVED_EVENT = "book:realignment-items-saved";
const DEBIT_PRIO_VALUE = "_book_debitedprioritization_value";
const CREDIT_PRIO_VALUE = "_book_creditedprioritization_value";
const PAYER_CONCURRENCE = "book_payerconcurrence";
const PAYEE_CONCURRENCE = "book_payeeconcurrence";
const FORMATTED = "@OData.Community.Display.V1.FormattedValue";
// Text + date columns stamped on every approve / deny click, in the same save as the
// decision, so flows and views can filter on the step without re-deriving the chain.
const APPROVAL_STATUS = "book_approvalstatus";
const APPROVAL_STATUS_UPDATED_ON = "book_approvalstatusupdatedon";

const PRIO_ENTITY = "book_prioritization";
const PRIO_STATE_VALUE = "_book_state_value";
const STATE_ENTITY = "book_state";
const STATE_BU_VALUE = "_owningbusinessunit_value";
const USER_ENTITY = "systemuser";
const USER_BU_VALUE = "_businessunitid_value";

// book_newstateapproved / book_bedecision option-set values. These mirror
// Plugins/Constants/OptionSetValues.cs::RealignmentBEDecisionValues, which flags
// that the numeric values (0/1) should be confirmed in the target env. If the
// option set is ever recreated with 100000000-based values, change these two.
const APPROVED_VALUE = 0;
const DENIED_VALUE = 1;

// Role gate — mirrors RealignmentValidator.EnforceApprovalRoles. UX only; the
// plugin remains the authoritative check.
const STATE_ROLES = [
  "Book - State Approver",
  "Book - State Administrator",
  "Book - Checkbook Administrator",
];
const BE_ROLES = ["Book - Budget Executor", "Book - Checkbook Administrator"];
const RI_ROLES = ["Book - Resource Integrator", "Book - Checkbook Administrator"];
const CSOR_ROLES = ["Book - CSOR", "Book - Checkbook Administrator"];
const CHECKBOOK_ADMIN = "Book - Checkbook Administrator";

type Stage = "state" | "npm" | "ri" | "csor" | "be" | "done";

interface RealignmentRecord {
  stateApproved: boolean;
  stateDenied: boolean;
  riApproved: boolean;
  riDenied: boolean;
  csorApproved: boolean;
  csorDenied: boolean;
  beApproved: boolean;
  beDenied: boolean;
  sameFundSag: boolean;
  hasPriors: boolean;
  // FY26-and-earlier (or no fiscal year): RF-to-RF keeps the old NPM → BE chain.
  isLegacyFy: boolean;
  // Saved shell with nothing entered yet (no items, no legacy lookups): there is
  // no approval path to show, and guessing one reads as RF-to-RF (NPM then BE).
  isEmptyShell: boolean;
  denialReason: string | null;
  payerConcurrence: string | null;
  payeeConcurrence: string | null;
  // Owning BU of the debiting state, compared to the caller's BU to gate the
  // State approval (mirrors StateScopeHelper.IsUserInStateBU on the plugin
  // side). Null when there is no debiting Prioritization (RF-to-RF) or it has
  // no state.
  debitStateBUId: string | null;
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

/**
 * Resolves the debiting state's owning business unit by hopping the realignment's
 * debit Prioritization → book_state → owning BU. Returns null when any hop is
 * missing (e.g. an RF-to-RF realignment with no debit Prio).
 */
async function resolveDebitStateBU(
  webAPI: WebApi,
  prioId: string | null
): Promise<string | null> {
  if (!prioId) return null;
  try {
    const prio = await webAPI.retrieveRecord(
      PRIO_ENTITY,
      prioId.replace(/[{}]/g, ""),
      `?$select=${PRIO_STATE_VALUE}`
    );
    const stateId = prio[PRIO_STATE_VALUE] as string | null;
    if (!stateId) return null;
    const state = await webAPI.retrieveRecord(
      STATE_ENTITY,
      stateId.replace(/[{}]/g, ""),
      `?$select=${STATE_BU_VALUE}`
    );
    return (state[STATE_BU_VALUE] as string | null) ?? null;
  } catch {
    return null;
  }
}

interface Shape {
  /** National (RF-to-RF) chain: RI → CSOR → (BE). Everything else is the State chain. */
  isOpr: boolean;
  hasStateStage: boolean;
  hasBEStage: boolean;
  stages: { key: Stage; label: string }[];
}

/**
 * Picks the chevron set for the realignment's shape:
 *   • Prior→Prior, same Fund/SAG  → State Approval (terminal)
 *   • Prior→Prior, cross Fund/SAG → State Approval → NPM Concurrence → BE Approval
 *   • RF→RF (National), same Fund/SAG  → RI Approval → CSOR Approval → Completed
 *   • RF→RF (National), cross Fund/SAG → RI Approval → CSOR Approval → BE Approval → Completed
 * On the State chain NPM Concurrence is a display/soft stage: it has no dedicated
 * field and only clears when a Budget Executor approves.
 */
function shapeOf(rec: RealignmentRecord): Shape {
  if (!rec.hasPriors && rec.isLegacyFy) {
    // FY26-and-earlier RF-to-RF keeps the previous chain.
    return {
      isOpr: false,
      hasStateStage: false,
      hasBEStage: true,
      stages: [
        { key: "npm", label: "NPM Concurrence" },
        { key: "be", label: "BE Approval" },
        { key: "done", label: "Approved" },
      ],
    };
  }
  if (!rec.hasPriors) {
    const stages: { key: Stage; label: string }[] = [
      { key: "ri", label: "Awaiting RI Approval" },
      { key: "csor", label: "Awaiting CSOR Approval" },
    ];
    if (!rec.sameFundSag) stages.push({ key: "be", label: "Awaiting BE Approval" });
    stages.push({ key: "done", label: "Completed" });
    return { isOpr: true, hasStateStage: false, hasBEStage: !rec.sameFundSag, stages };
  }
  if (rec.sameFundSag) {
    return {
      isOpr: false,
      hasStateStage: true,
      hasBEStage: false,
      stages: [
        { key: "state", label: "State Approval" },
        { key: "done", label: "Approved" },
      ],
    };
  }
  return {
    isOpr: false,
    hasStateStage: true,
    hasBEStage: true,
    stages: [
      { key: "state", label: "State Approval" },
      { key: "be", label: "BE Approval" },
      { key: "done", label: "Approved" },
    ],
  };
}

interface Progress {
  shape: Shape;
  anyDenied: boolean;
  awaitingState: boolean;
  awaitingRI: boolean;
  awaitingCSOR: boolean;
  awaitingBE: boolean;
  done: boolean;
  current: Stage;
}

/** Where the realignment stands on its chain. */
function progressOf(rec: RealignmentRecord): Progress {
  const shape = shapeOf(rec);
  const anyDenied = shape.isOpr
    ? rec.riDenied || rec.csorDenied || rec.beDenied
    : rec.stateDenied || rec.beDenied;

  // Ownership: at any active moment exactly one side may act.
  //   State chain: the State (until it has approved) else the Budget Executor.
  //     This is what enforces "State cannot push past NPM; BE can."
  //   National chain:   RI, then CSOR, then (cross Fund/SAG only) the Budget Executor.
  const awaitingState = shape.hasStateStage && !rec.stateApproved && !anyDenied;
  const awaitingRI = shape.isOpr && !rec.riApproved && !anyDenied;
  const awaitingCSOR = shape.isOpr && rec.riApproved && !rec.csorApproved && !anyDenied;
  const awaitingBE = shape.isOpr
    ? shape.hasBEStage && rec.riApproved && rec.csorApproved && !rec.beApproved && !anyDenied
    : shape.hasBEStage && !awaitingState && !rec.beApproved && !anyDenied;
  const done = !awaitingState && !awaitingRI && !awaitingCSOR && !awaitingBE && !anyDenied;

  const current: Stage = awaitingState
    ? "state"
    : awaitingRI
    ? "ri"
    : awaitingCSOR
    ? "csor"
    : awaitingBE
    ? shape.isOpr || shape.hasStateStage
      ? "be"
      : "npm"
    : "done";

  return { shape, anyDenied, awaitingState, awaitingRI, awaitingCSOR, awaitingBE, done, current };
}

/** Text written to book_approvalstatus for a record in this state. */
function approvalStatusOf(rec: RealignmentRecord): string {
  const p = progressOf(rec);
  if (p.anyDenied) return "Denied";
  switch (p.current) {
    case "state":
      return "Awaiting State Approval";
    case "npm":
      return "Awaiting NPM Concurrence";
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

export const RealignmentApprovalProcessApp: React.FC<
  RealignmentApprovalProcessProps
> = ({ webAPI, userSettings, entityId, resolveEntityId, entityName, isDisabled }) => {
  const styles = useStyles();
  const buttons = useButtonStyles();
  const tint = buttons.coloredHover;
  const [record, setRecord] = React.useState<RealignmentRecord | null>(null);
  const [userRoles, setUserRoles] = React.useState<Set<string>>(new Set());
  const [userBUId, setUserBUId] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [denyReason, setDenyReason] = React.useState("");
  const [denyOpen, setDenyOpen] = React.useState(false);
  // A record created on this form has no id at first render, and the framework
  // does not reliably re-render the control with one after the first save. Poll
  // the form for the id until it exists so the bar appears without a refresh.
  const [liveId, setLiveId] = React.useState("");
  React.useEffect(() => {
    if (entityId || liveId) return;
    const timer = window.setInterval(() => {
      const id = resolveEntityId();
      if (id) setLiveId(id);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [entityId, liveId, resolveEntityId]);
  const cleanId = React.useMemo(
    () => (entityId || liveId || "").replace(/[{}]/g, ""),
    [entityId, liveId]
  );

  const reload = React.useCallback(async () => {
    if (!cleanId) {
      setLoading(false);
      return;
    }
    try {
      const rec = await webAPI.retrieveRecord(
        entityName || REALIGNMENT_ENTITY,
        cleanId,
        `?$select=${STATE_APPROVED},${BE_DECISION},${RI_DECISION},${CSOR_DECISION},${NEW_FISCAL_YEAR},${FISCAL_YEAR},${DENIAL_REASON},${SAME_FUND_SAG},${ALL_SAME_FUND_SAG},${ENTRY_MODE},${PAYER_CONCURRENCE},${PAYEE_CONCURRENCE},${DEBIT_PRIO_VALUE},${CREDIT_PRIO_VALUE},${DEBIT_LOA_VALUE},${CREDIT_LOA_VALUE}`
      );

      const stateVal = rec[STATE_APPROVED] as number | null;
      const beVal = rec[BE_DECISION] as number | null;
      const riVal = rec[RI_DECISION] as number | null;
      const csorVal = rec[CSOR_DECISION] as number | null;
      const fyRaw = (rec[NEW_FISCAL_YEAR] ?? rec[FISCAL_YEAR]) as number | null | undefined;
      const isLegacyFy = fyRaw == null || fyRaw % 100 <= LEGACY_LAST_FY;
      const debitPrioId = rec[DEBIT_PRIO_VALUE] as string | null;
      const creditPrioId = rec[CREDIT_PRIO_VALUE] as string | null;
      const entryMode = rec[ENTRY_MODE] as number | null;

      // Shape: item-based realignments (entry mode set) come from the item rollup
      // (book_allsamefundsag + State/National entry mode), mirroring RealignmentValidator;
      // legacy single-row realignments use the parent Prio lookups + book_samefundandsag.
      const isItemBased = entryMode !== null && entryMode !== undefined;
      const hasPriors = isItemBased
        ? entryMode === ENTRY_MODE_STATE
        : !!debitPrioId && !!creditPrioId;
      const sameFundSag = isItemBased ? !!rec[ALL_SAME_FUND_SAG] : !!rec[SAME_FUND_SAG];

      const debitStateBU = await resolveDebitStateBU(webAPI, debitPrioId);

      setRecord({
        stateApproved: stateVal === APPROVED_VALUE,
        stateDenied: stateVal === DENIED_VALUE,
        riApproved: riVal === APPROVED_VALUE,
        riDenied: riVal === DENIED_VALUE,
        csorApproved: csorVal === APPROVED_VALUE,
        csorDenied: csorVal === DENIED_VALUE,
        beApproved: beVal === APPROVED_VALUE,
        beDenied: beVal === DENIED_VALUE,
        sameFundSag,
        hasPriors,
        isLegacyFy,
        isEmptyShell:
          !isItemBased &&
          !debitPrioId &&
          !creditPrioId &&
          !rec[DEBIT_LOA_VALUE] &&
          !rec[CREDIT_LOA_VALUE],
        denialReason: (rec[DENIAL_REASON] as string | null) ?? null,
        payerConcurrence: (rec[`${PAYER_CONCURRENCE}${FORMATTED}`] as string | null) ?? null,
        payeeConcurrence: (rec[`${PAYEE_CONCURRENCE}${FORMATTED}`] as string | null) ?? null,
        debitStateBUId: debitStateBU,
      });
    } catch (e: any) {
      setError(e?.message ?? "Failed to load Realignment record.");
    } finally {
      setLoading(false);
    }
  }, [cleanId, entityName, webAPI]);

  const loadRoles = React.useCallback(async () => {
    const userId = (userSettings.userId || "").replace(/[{}]/g, "");
    if (!userId) return;
    try {
      // Role query mirrors UserRoleHelper: direct assignments
      // (systemuserroles_association) OR team-derived roles
      // (teamroles_association → teammembership_association). Fetch the caller's
      // BU in parallel — it gates the State approval alongside the role check.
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

  // Re-read the shape when the builder saves its items on this form.
  React.useEffect(() => {
    const onItemsSaved = (): void => void reload();
    window.addEventListener(ITEMS_SAVED_EVENT, onItemsSaved);
    return () => window.removeEventListener(ITEMS_SAVED_EVENT, onItemsSaved);
  }, [reload]);

  const isCheckbookAdmin = React.useMemo(
    () => userRoles.has(CHECKBOOK_ADMIN),
    [userRoles]
  );
  const hasStateRole = React.useMemo(
    () => STATE_ROLES.some((r) => userRoles.has(r)),
    [userRoles]
  );
  const hasBERole = React.useMemo(
    () => BE_ROLES.some((r) => userRoles.has(r)),
    [userRoles]
  );
  const hasRIRole = React.useMemo(
    () => RI_ROLES.some((r) => userRoles.has(r)),
    [userRoles]
  );
  const hasCSORRole = React.useMemo(
    () => CSOR_ROLES.some((r) => userRoles.has(r)),
    [userRoles]
  );
  const sameBU = React.useCallback(
    (stateBUId: string | null) => {
      if (isCheckbookAdmin) return true;
      if (!stateBUId || !userBUId) return false;
      return (
        stateBUId.replace(/[{}]/g, "").toLowerCase() ===
        userBUId.replace(/[{}]/g, "").toLowerCase()
      );
    },
    [isCheckbookAdmin, userBUId]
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
      await webAPI.updateRecord(entityName || REALIGNMENT_ENTITY, cleanId, {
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

  if (loading) {
    return (
      <FluentProvider theme={checkbookTheme} style={{ width: "100%" }}>
        <div className={styles.root}>
          <Spinner size="tiny" label="Loading Realignment status..." />
        </div>
      </FluentProvider>
    );
  }

  if (!record) {
    return (
      <FluentProvider theme={checkbookTheme} style={{ width: "100%" }}>
        <div className={styles.root}>
          <Text>Save the Realignment first to see the approval process.</Text>
        </div>
      </FluentProvider>
    );
  }

  if (record.isEmptyShell) {
    return (
      <FluentProvider theme={checkbookTheme} style={{ width: "100%" }}>
        <div className={styles.root}>
          <Text>Add and save the realignment items below to see the approval path.</Text>
        </div>
      </FluentProvider>
    );
  }

  const { shape, anyDenied, awaitingState, awaitingRI, awaitingCSOR, awaitingBE, done, current } =
    progressOf(record);
  /** Approves: saves the decision with the Approval Status the change leads to. */
  const approve = (patch: Record<string, unknown>, next: Partial<RealignmentRecord>): void =>
    void updateFields(patch, approvalStatusOf({ ...record, ...next }));

  // "Complete" per chevron. On the State chain NPM completes only when BE approves
  // (BE moves the record forward past it), so npm/be light up together.
  const flagFor = (key: Stage): boolean => {
    if (key === "state") return record.stateApproved;
    if (key === "ri") return record.riApproved;
    if (key === "csor") return record.csorApproved;
    if (key === "npm") return record.beApproved;
    if (key === "be") return record.beApproved;
    // done
    return done;
  };

  // Approved and Denied are final: every step goes inactive under the outcome overlay.
  const outcome: Outcome | null = anyDenied ? "denied" : done ? "approved" : null;

  const isCurrent = (key: Stage): boolean => !outcome && key === current;
  const chevronClass = (key: Stage, i: number): string =>
    mergeClasses(
      styles.chevron,
      i === 0 && styles.chevronFirst,
      i === shape.stages.length - 1 && styles.chevronLast,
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

  const canApproveState = hasStateRole && sameBU(record.debitStateBUId);
  const canDeny =
    (awaitingState && (hasStateRole || isCheckbookAdmin)) ||
    (awaitingRI && hasRIRole) ||
    (awaitingCSOR && hasCSORRole) ||
    (awaitingBE && hasBERole);

  const doDeny = async () => {
    // Deny writes the choice field owned by the active stage. On denial the
    // RealignmentProcessor deactivates the record, so this is terminal — there
    // is no "return to editing" (unlike State Swaps, whose denial resets flags).
    const field = awaitingState
      ? STATE_APPROVED
      : awaitingRI
      ? RI_DECISION
      : awaitingCSOR
      ? CSOR_DECISION
      : BE_DECISION;
    const saved = await updateFields(
      {
        [field]: DENIED_VALUE,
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
      {shape.stages.map((s, i) => (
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

        {SHOW_NPM_CONCURRENCE_BANNER && awaitingBE && !shape.isOpr && (
          <Banner kind="info" title="NPM Concurrence">
            Concurrence is not yet enforced (no dedicated NPM contacts). The record is parked here until a Budget
            Executor approves.
            {(record.payerConcurrence ?? record.payeeConcurrence) &&
              ` Payer: ${record.payerConcurrence ?? "—"}; Payee: ${record.payeeConcurrence ?? "—"}.`}
          </Banner>
        )}

        {!anyDenied && !done && (
          <div className={styles.actionsRow}>
            {awaitingState && (
              <Button
                appearance="subtle"
                className={mergeClasses(buttons.approveGreen, tint)}
                icon={<BadgeCheckIcon />}
                disabled={busy || isDisabled || !canApproveState}
                onClick={() => approve({ [STATE_APPROVED]: APPROVED_VALUE }, { stateApproved: true })}
              >
                State Approve
              </Button>
            )}
            {awaitingRI && (
              <Button
                appearance="subtle"
                className={mergeClasses(buttons.approveGreen, tint)}
                icon={<BadgeCheckIcon />}
                disabled={busy || isDisabled || !hasRIRole}
                onClick={() => approve({ [RI_DECISION]: APPROVED_VALUE }, { riApproved: true })}
              >
                RI Approve
              </Button>
            )}
            {awaitingCSOR && (
              <Button
                appearance="subtle"
                className={mergeClasses(buttons.approveGreen, tint)}
                icon={<BadgeCheckIcon />}
                disabled={busy || isDisabled || !hasCSORRole}
                onClick={() => approve({ [CSOR_DECISION]: APPROVED_VALUE }, { csorApproved: true })}
              >
                CSOR Approve
              </Button>
            )}
            {awaitingBE && (
              <Button
                appearance="subtle"
                className={mergeClasses(buttons.approveGreen, tint)}
                icon={<BadgeCheckIcon />}
                disabled={busy || isDisabled || !hasBERole}
                onClick={() => approve({ [BE_DECISION]: APPROVED_VALUE }, { beApproved: true })}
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
                  <DialogTitle>Deny Realignment</DialogTitle>
                  <DialogContent>
                    <div className={styles.reasonBlock}>
                      <Text>
                        Denial closes this Realignment. The reason is recorded on
                        the record. Create a new Realignment to try again.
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

            {awaitingState && !canApproveState && (
              <Text className={styles.helper}>
                {!hasStateRole
                  ? "Only State Approvers, State Administrators, or Checkbook Administrators can approve the State stage."
                  : "Only users in the debiting state's business unit can approve the State stage."}
              </Text>
            )}
            {awaitingRI && !hasRIRole && (
              <Text className={styles.helper}>
                Only Resource Integrators or Checkbook Administrators can approve RI.
              </Text>
            )}
            {awaitingCSOR && !hasCSORRole && (
              <Text className={styles.helper}>
                Only CSOR users or Checkbook Administrators can approve CSOR.
              </Text>
            )}
            {awaitingBE && !hasBERole && (
              <Text className={styles.helper}>
                Only Budget Executors or Checkbook Administrators can approve BE.
              </Text>
            )}
          </div>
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
