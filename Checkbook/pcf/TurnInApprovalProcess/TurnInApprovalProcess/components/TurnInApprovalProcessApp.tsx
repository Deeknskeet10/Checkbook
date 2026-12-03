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
import { BadgeCheckIcon, Banner, BRAND, BRAND_DARK, BRAND_LIGHT, checkbookTheme, CloseIcon, useButtonStyles } from "./ui";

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
// Fired on window by the TurnInBuilder control after it saves the Turn-In Items.
const ITEMS_SAVED_EVENT = "book:turnin-items-saved";

// Role gate — mirrors TurnInValidator.EnforceApprovalRoles. This is UX
// only; the plugin remains the authoritative check.
const STATE_ROLES = [
  "Book - State Approver",
  "Book - State Administrator",
  "Book - Checkbook Administrator",
];
const BE_ROLES = ["Book - Budget Executor", "Book - Checkbook Administrator"];
// FY27 Requirement Funding Turn-Ins take the same two steps as every Turn-In: the NPM submits
// (carried on book_stateapproved — no State team is involved), then BE decides. Resource
// Integrator / CSOR may also give the final decision.
const RF_SUBMIT_ROLES = ["Book - NPM", "Book - Checkbook Administrator"];
const RF_DECIDE_ROLES = [
  "Book - Budget Executor",
  "Book - Resource Integrator",
  "Book - CSOR",
  "Book - Checkbook Administrator",
];
const FISCAL_YEAR = "book_fiscalyear";
const FIRST_RF_ROUTE_FY = 2027;
// FY27+: every Turn-In goes State -> BE (the BE step is always shown, even when
// book_requiresbeapproval is false). A BE Deny is final: status = Denied, State approval is
// cleared (the signal TurnInDeactivator keys on) and the record is deactivated and kept for
// record keeping — the user must create a new Turn-In.
const FIRST_ALWAYS_BE_FY = 2027;
const TURNIN_STATUS = "book_turninstatus";
const DENIAL_REASON = "book_denialreason";
// book_turninstatus: Pending 0 / Awaiting BE Approval 1 / Approved 2 / Denied 3.
const TURNIN_STATUS_DENIED = 3;
const ORIGIN = "book_origin";
const ORIGIN_SWEEP = 1;
const TURNIN_ITEM_ENTITY = "book_turninitems";
const STATECODE_ACTIVE = 0;

type Stage = "state" | "be" | "done";

interface TurnInRecord {
  stateApproved: boolean;
  beApproved: boolean;
  requiresBEApproval: boolean;
  /** FY27+: the BE step is mandatory for every Turn-In, independent of requiresBEApproval. */
  beAlways: boolean;
  /** book_turninstatus = Denied — final; the Turn-In is kept for record keeping only. */
  denied: boolean;
  denialReason: string | null;
  /** FY27+ Requirement Funding Turn-In: NPM submits (first step), then BE / RI / CSOR decides. */
  rfRoute: boolean;
  /**
   * Has at least one active line with a Prioritization or Requirement Funding. Sweep
   * Turn-Ins are approved with zero lines (AFP-only path), so they always count as built.
   */
  built: boolean;
}

const useStyles = makeStyles({
  provider: {
    width: "100%",
    boxSizing: "border-box",
  },
  root: {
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
  // Done / Denied: the steps are hidden; one rounded rectangle with the label centred.
  done: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    minHeight: "40px",
    ...shorthands.borderRadius("8px"),
    backgroundColor: BRAND,
    color: "#ffffff",
    fontWeight: tokens.fontWeightSemibold,
  },
  denied: {
    backgroundColor: "#fee2e2",
    color: "#7f1d1d",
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
  // Design Documentation §6 editable field (#f7f7f7 rest; white + #b2c3f4 border on hover).
  editable: {
    backgroundColor: "#f7f7f7",
    ...shorthands.border("2px", "solid", "transparent"),
    ":hover": {
      backgroundColor: "#fff",
      ...shorthands.borderColor("#b2c3f4 !important"),
    },
  },
});

function stageOf(rec: TurnInRecord): Stage {
  if (!rec.stateApproved) return "state";
  if ((rec.requiresBEApproval || rec.beAlways) && !rec.beApproved) return "be";
  return "done";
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
          `?$select=${STATE_APPROVED},${BE_APPROVED},${REQUIRES_BE},${FISCAL_YEAR},${ORIGIN},${TURNIN_STATUS},${DENIAL_REASON}`
        ),
        webAPI.retrieveMultipleRecords(
          TURNIN_ITEM_ENTITY,
          `?$select=_book_turnin_value&$filter=_book_turnin_value eq ${cleanId}` +
            ` and statecode eq ${STATECODE_ACTIVE}` +
            " and (_book_prioritization_value ne null or _book_requirementfunding_value ne null)&$top=1"
        ),
      ]);
      const fyRaw: unknown = rec[FISCAL_YEAR];
      const fy = typeof fyRaw === "number" ? fyRaw : 0;
      setRecord({
        stateApproved: !!rec[STATE_APPROVED],
        beApproved: !!rec[BE_APPROVED],
        requiresBEApproval: !!rec[REQUIRES_BE],
        beAlways: fy >= FIRST_ALWAYS_BE_FY,
        denied: rec[TURNIN_STATUS] === TURNIN_STATUS_DENIED,
        denialReason: typeof rec[DENIAL_REASON] === "string" && rec[DENIAL_REASON] !== "" ? (rec[DENIAL_REASON]) : null,
        rfRoute: !!rec[REQUIRES_BE] && fy >= FIRST_RF_ROUTE_FY,
        built: rec[ORIGIN] === ORIGIN_SWEEP || lines.entities.length > 0,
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
  // items — whether BE Approval is needed depends on them, so re-read the record.
  React.useEffect(() => {
    const onSaved = (): void => void reload();
    window.addEventListener(ITEMS_SAVED_EVENT, onSaved);
    return () => window.removeEventListener(ITEMS_SAVED_EVENT, onSaved);
  }, [reload]);

  const rfRoute = !!record?.rfRoute;
  const canApproveState = React.useMemo(
    () => (rfRoute ? RF_SUBMIT_ROLES : STATE_ROLES).some((r) => userRoles.has(r)),
    [userRoles, rfRoute]
  );
  const canApproveBE = React.useMemo(
    () => (rfRoute ? RF_DECIDE_ROLES : BE_ROLES).some((r) => userRoles.has(r)),
    [userRoles, rfRoute]
  );

  /** Returns true when the save went through. */
  const update = async (payload: Record<string, unknown>): Promise<boolean> => {
    if (!cleanId) return false;
    setBusy(true);
    setError(null);
    try {
      await webAPI.updateRecord(entityName || TURNIN_ENTITY, cleanId, payload);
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

  const setFlag = (field: string, value: boolean) => update({ [field]: value });

  // Both denials are confirmed in a dialog and record the reason.
  // FY27+ BE Deny is final: Status -> Denied and State approval cleared in one save;
  // TurnInDeactivator keys on the State flag flipping true -> false and deactivates the record.
  // Pre-FY27 Deny only clears State approval (returns the Turn-In to State).
  const doDeny = async () => {
    const saved = await update({
      [STATE_APPROVED]: false,
      ...(record?.beAlways ? { [TURNIN_STATUS]: TURNIN_STATUS_DENIED } : {}),
      [DENIAL_REASON]: denyReason.trim() || null,
    });
    // On failure the error banner shows; keep the typed reason for the next try.
    if (saved) setDenyReason("");
    setDenyOpen(false);
  };

  if (loading) {
    return (
      <FluentProvider theme={checkbookTheme} className={styles.provider}>
        <div className={styles.root}>
          <Spinner size="tiny" label="Loading Turn-In status..." />
        </div>
      </FluentProvider>
    );
  }

  if (!record) {
    return (
      <FluentProvider theme={checkbookTheme} className={styles.provider}>
        <div className={styles.root}>
          <Text>Save the Turn-In first to see the approval process.</Text>
        </div>
      </FluentProvider>
    );
  }

  // Denied is terminal: no stage chevrons or actions, just the outcome. The record is kept
  // (inactive) for record keeping; a new Turn-In must be created instead.
  if (record.denied) {
    return (
      <FluentProvider theme={checkbookTheme} className={styles.provider}>
        <div className={styles.root}>
          <div className={mergeClasses(styles.done, styles.denied)} role="status">
            <Text weight="semibold">Denied</Text>
          </div>
          <Banner kind="error" title="Turn-In denied">
            {record.denialReason ?? "No reason recorded."}
            <br />
            This Turn-In is kept for record keeping. Create a new Turn-In to resubmit.
          </Banner>
        </div>
      </FluentProvider>
    );
  }

  const current = stageOf(record);
  // FY27+: the BE step is always visible. Pre-FY27 it only appears when BE is required.
  const showBE = record.requiresBEApproval || record.beAlways;
  // Nothing to approve yet: no Prioritization or Requirement Funding lines are saved.
  const notBuilt = !record.built && current !== "done";
  const blocked = busy || isDisabled || notBuilt;

  // Stage list — index used to decide past/current/future styling.
  const stages: { key: Stage; label: string }[] = [
    { key: "state", label: record.rfRoute ? "NPM Approval" : "State Approval" },
    ...(showBE ? [{ key: "be" as Stage, label: "BE Approval" }] : []),
    { key: "done", label: "Approved" },
  ];
  const currentIdx = stages.findIndex((s) => s.key === current);

  const iconFor = (idx: number) => {
    if (idx < currentIdx) return <IconCheck />;
    if (idx === currentIdx) return <IconCurrent />;
    return <IconFuture />;
  };

  return (
    <FluentProvider theme={checkbookTheme} className={styles.provider}>
      <div className={styles.root}>
        {current === "done" ? (
          // Final step reached: hide every step, show the final step's label in one rounded rectangle.
          <div className={styles.done} role="status">
            <Text weight="semibold">{stages[currentIdx].label}</Text>
          </div>
        ) : (
          <div className={styles.chevronRow}>
            {stages.map((s, i) => (
              <div
                key={s.key}
                aria-current={i === currentIdx ? "step" : undefined}
                className={mergeClasses(
                  styles.chevron,
                  i === 0 && styles.chevronFirst,
                  i === stages.length - 1 && styles.chevronLast,
                  i < currentIdx && styles.chevronPast,
                  i === currentIdx && styles.chevronCurrent
                )}
              >
                {iconFor(i)}
                <Text weight="semibold">{s.label}</Text>
              </div>
            ))}
          </div>
        )}

        <div className={styles.actionsRow}>
          {current === "state" && (
            <>
              <Button
                appearance="subtle"
                className={buttons.approve}
                icon={<BadgeCheckIcon />}
                disabled={blocked || !canApproveState}
                onClick={() => void setFlag(STATE_APPROVED, true)}
              >
                {record.rfRoute ? "Submit — NPM" : "Approve — State"}
              </Button>
              {!canApproveState && (
                <Text className={styles.helper}>
                  {record.rfRoute
                    ? "Only NPMs or Checkbook Administrators can submit a Requirement Funding Turn-In."
                    : "Only State Approvers, State Administrators, or Checkbook Administrators can approve."}
                </Text>
              )}
            </>
          )}

          {current === "be" && (
            <>
              <Button
                appearance="subtle"
                className={buttons.approve}
                icon={<BadgeCheckIcon />}
                disabled={blocked || !canApproveBE}
                onClick={() => void setFlag(BE_APPROVED, true)}
              >
                Approve — Budget Execution
              </Button>
              {/* FY27+: only BE can Deny (final). Pre-FY27: State returns it to State approval. */}
              <Dialog
                open={denyOpen}
                onOpenChange={(_, data) => {
                  if (!busy) setDenyOpen(data.open);
                }}
              >
                <DialogTrigger disableButtonEnhancement>
                  <Button
                    appearance="subtle"
                    className={buttons.deny}
                    icon={<CloseIcon />}
                    disabled={busy || isDisabled || !(record.beAlways ? canApproveBE : canApproveState)}
                  >
                    {record.beAlways ? "Deny" : "Deny (return to State)"}
                  </Button>
                </DialogTrigger>
                <DialogSurface>
                  <DialogBody>
                    <DialogTitle>Deny Turn-In</DialogTitle>
                    <DialogContent>
                      <div className={styles.reasonBlock}>
                        <Text>
                          {record.beAlways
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
                      <Button appearance="secondary" disabled={busy} onClick={() => setDenyOpen(false)}>
                        Cancel
                      </Button>
                      <Button appearance="primary" className={buttons.confirmDeny} icon={<CloseIcon />} disabled={busy} onClick={() => void doDeny()}>
                        Confirm denial
                      </Button>
                    </DialogActions>
                  </DialogBody>
                </DialogSurface>
              </Dialog>
              {!canApproveBE && (
                <Text className={styles.helper}>
                  {record.rfRoute
                    ? "Only Budget Executors, Resource Integrators, CSORs, or Checkbook Administrators can approve BE."
                    : "Only Budget Executors or Checkbook Administrators can approve BE."}
                </Text>
              )}
            </>
          )}

          {current === "done" && (
            <Text>This Turn-In is fully approved.</Text>
          )}
        </div>

        {notBuilt && (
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
