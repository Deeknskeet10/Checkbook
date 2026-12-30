import * as React from "react";
import {
  Button,
  FluentProvider,
  Spinner,
  Text,
  makeStyles,
  mergeClasses,
  shorthands,
  tokens,
} from "@fluentui/react-components";
import {
  CB,
  RefreshIcon,
  TagLabel,
  borderedClass,
  buttonSize,
  checkbookTheme,
  formatMoney,
  useButtonStyles,
} from "./designSystem";
import { FundingChips, GridMoneyInput, MoneyText, SaveIcon, SplitTwoIcon, UndoArrowIcon } from "./dataGrid";

/**
 * Spend plan of an FY27+ State UFR: one row, how the State would spend the unfunded amount.
 * The current and later months can be changed at any time; a month locks when it ends. The total
 * may differ from the unfunded amount (warning only). The server rules are in UfrSpendPlan.cs.
 * The styling is a copy of PrioritizationSpendPlanGrid's: change both together.
 */

const SPEND_PLAN_ENTITY = "book_spendplan";
const UFR_ENTITY = "book_unfundedrequests";
/** book_ufrtype: 0 = State, 1 = OPR. */
const UFR_TYPE_STATE = 0;
/** book_rowtype of a State UFR plan. */
const ROW_TYPE_UFR = 3;
/** State UFRs of earlier fiscal years have no Spend Plan. */
const MIN_FISCAL_YEAR = 2027;

const FV = "@OData.Community.Display.V1.FormattedValue";

/** Federal FY months in order, with their FY27+ decimal column names. */
const MONTHS: { label: string; col: string }[] = [
  { label: "Oct", col: "book_newoctober" },
  { label: "Nov", col: "book_newnovember" },
  { label: "Dec", col: "book_newdecember" },
  { label: "Jan", col: "book_newjanuary" },
  { label: "Feb", col: "book_newfebruary" },
  { label: "Mar", col: "book_newmarch" },
  { label: "Apr", col: "book_newapril" },
  { label: "May", col: "book_newmay" },
  { label: "Jun", col: "book_newjune" },
  { label: "Jul", col: "book_newjuly" },
  { label: "Aug", col: "book_newaugust" },
  { label: "Sep", col: "book_newseptember" },
];

export interface UfrSpendPlanGridProps {
  webAPI: ComponentFramework.WebApi;
  isDisabled: boolean;
  width: number;
  ufrId: string | null;
}

interface UfrInfo {
  name: string;
  isState: boolean;
  fiscalYear: number | null;
  unfunded: number;
}

type Amounts = (number | null)[];

interface Loaded {
  ufr: UfrInfo;
  /** null until the State first saves a plan. */
  planId: string | null;
  months: Amounts;
}

const useStyles = makeStyles({
  root: {
    ...shorthands.padding("8px"),
    boxSizing: "border-box",
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
    fontFamily: tokens.fontFamilyBase,
    color: tokens.colorNeutralForeground1,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  toolbar: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    rowGap: "8px",
    columnGap: "12px",
    ...shorthands.padding("4px", "2px", "8px", "2px"),
  },
  toolbarTitle: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    columnGap: "12px",
    rowGap: "4px",
  },
  toolbarButtons: {
    display: "flex",
    columnGap: "8px",
    alignItems: "center",
  },
  // Action buttons (§5): subtle, borderless, icon + 14px label.
  toolbarButtonText: {
    color: tokens.colorNeutralForeground1,
    ...buttonSize,
    ":disabled": { opacity: 0.7, filter: "saturate(0)", cursor: "not-allowed" },
  },
  banner: {
    ...shorthands.padding("6px", "10px"),
    marginBottom: "8px",
    borderRadius: tokens.borderRadiusMedium,
    fontSize: tokens.fontSizeBase200,
    whiteSpace: "normal",
    overflowWrap: "break-word",
  },
  bannerError: {
    backgroundColor: tokens.colorPaletteRedBackground1,
    color: tokens.colorPaletteRedForeground1,
  },
  bannerSuccess: {
    backgroundColor: tokens.colorPaletteGreenBackground1,
    color: tokens.colorPaletteGreenForeground1,
  },
  bannerWarn: {
    backgroundColor: tokens.colorPaletteYellowBackground1,
    color: tokens.colorPaletteYellowForeground1,
  },
  // Holds the grid and its busy overlay.
  gridWrap: { position: "relative" },
  // Translucent white over the grid, above its sticky cells (z-index 1-2), with a centred
  // spinner; it also catches clicks so nothing is edited mid-save.
  busyOverlay: {
    position: "absolute",
    inset: 0,
    zIndex: 10,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255, 255, 255, 0.7)",
    cursor: "progress",
  },
  scrollContainer: {
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
    maxHeight: "640px",
    overflowX: "auto",
    overflowY: "auto",
  },
  // Datagrid (Design Documentation.md §7 "Datagrid"): a compact, spreadsheet-style
  // table, `border-collapse: collapse`. 13px text; editable cells are the grey §6
  // input filling the whole cell, outlined by a 1px `#ddd` border (shared with
  // their neighbours); every other cell is plain white with no border. The
  // header and the narrow label column stay pinned; scrolls both ways.
  table: {
    width: "100%",
    minWidth: "1564px", // 96 label + 12 x 112 months + 124 total
    // Fixed layout + <colgroup>: the width comes from the columns.
    tableLayout: "fixed",
    borderCollapse: "collapse",
    fontSize: "13px",
    lineHeight: "16px",
    fontVariantNumeric: "tabular-nums",
  },
  // Month header (§7): no fill, 11px / 700 / UPPERCASE.
  subHead: {
    height: "32px",
    ...shorthands.padding("0", "6px"),
    verticalAlign: "middle",
    backgroundColor: "#fff",
    border: "none",
    color: tokens.colorNeutralForeground2,
    fontSize: "11px",
    lineHeight: "16px",
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: "0.05em",
    whiteSpace: "nowrap",
    textAlign: "right",
  },
  subHeadLabel: {
    position: "sticky",
    left: 0,
    zIndex: 1,
  },
  // Non-editable cell: white, no border.
  cell: {
    height: "36px",
    ...shorthands.padding("0", "6px"),
    verticalAlign: "middle",
    whiteSpace: "nowrap",
    textAlign: "right",
    backgroundColor: "#fff",
    border: "none",
  },
  // Editable cell: no padding, the input is the cell. The 1px `#ddd` border is the grid line.
  cellEdit: {
    height: "36px",
    ...shorthands.padding("0"),
    verticalAlign: "middle",
    backgroundColor: "#fff",
    border: "1px solid #ddd",
  },
  // Row label: narrow, pinned left, opaque so month cells do not show through while scrolling.
  labelCell: {
    position: "sticky",
    left: 0,
    zIndex: 1,
    width: "96px",
    minWidth: "96px",
    textAlign: "left",
    whiteSpace: "normal",
    color: tokens.colorNeutralForeground2,
    fontWeight: tokens.fontWeightSemibold,
  },
  totalCell: { fontWeight: tokens.fontWeightSemibold },
  // "Not created yet": the TagLabel pill in the §8 warning yellow.
  notCreatedChip: {
    display: "inline-flex",
    alignItems: "center",
    height: "24px",
    ...shorthands.padding("0", "10px"),
    boxSizing: "border-box",
    ...shorthands.borderRadius("999px"),
    backgroundColor: "#fef3c7",
    color: "#78350f",
    fontSize: "11px",
    fontWeight: 600,
    lineHeight: 1,
    whiteSpace: "nowrap",
  },
  // Blue outline button: white fill; text, icon and border take the brand colour (Save, Auto Distribute).
  brandButton: {
    color: CB.brand,
    ":hover": { color: CB.brand },
    ":hover:active": { color: CB.brand },
  },
  lockedCell: {
    color: tokens.colorNeutralForeground3,
  },
  lockIcon: { flexShrink: 0 },
  srOnly: {
    position: "absolute",
    width: "1px",
    height: "1px",
    overflow: "hidden",
    clip: "rect(0 0 0 0)",
    whiteSpace: "nowrap",
  },
  empty: {
    ...shorthands.padding("16px"),
    color: tokens.colorNeutralForeground3,
  },
});

/**
 * True once the FY month (0 = Oct … 11 = Sep) is over, in Eastern time; the current month is not.
 * Mirrors SpendPlanCalendar.MonthHasEnded on the server, which is the real gate.
 */
const monthHasEnded = (fiscalYear: number, idx: number): boolean => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "numeric",
  }).formatToParts(new Date());
  const part = (type: string): number =>
    Number(parts.find((p) => p.type === type)?.value);
  const calYear = idx < 3 ? fiscalYear - 1 : fiscalYear;
  const monthNum = ((idx + 9) % 12) + 1; // Oct=10 … Sep=9
  return part("year") * 12 + part("month") > calYear * 12 + monthNum;
};

const round2 = (n: number): number => Math.round(n * 100) / 100;

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function stripGuid(value: unknown): string | null {
  if (typeof value !== "string" || value === "") return null;
  return value.replace(/[{}]/g, "").toLowerCase();
}

/**
 * Reads the fiscal year from the raw option value; goal_fiscalyear values are
 * the calendar year itself, but fall back to parsing the label in case an
 * environment uses coded values.
 */
function parseFiscalYear(raw: unknown, label: string): number | null {
  const v = toNumber(raw);
  if (v !== null && v >= 1990 && v <= 2200) return v;
  const m = /(\d{4})/.exec(label);
  return m ? Number(m[1]) : null;
}

/**
 * Lock: Checkbook line icon (Design Documentation §10): 640 grid, round-capped
 * stroke, neutral grey `#727272`, 16px in-field size. Decorative; the cell
 * carries the "Locked" text for screen readers.
 */
const LockIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    className={className}
    width={16}
    height={16}
    viewBox="0 0 640 640"
    fill="none"
    stroke="#727272"
    strokeWidth={56}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <rect x="160" y="288" width="320" height="256" rx="48" />
    <path d="M224 288 V224 a96 96 0 0 1 192 0 V288" />
  </svg>
);

const total = (months: Amounts): number =>
  round2(months.reduce<number>((acc, m) => acc + (m ?? 0), 0));

const messageOf = (e: unknown, fallback: string): string =>
  (e as { message?: string })?.message ?? fallback;

async function load(webAPI: ComponentFramework.WebApi, ufrId: string): Promise<Loaded> {
  const [ufr, plans] = await Promise.all([
    webAPI.retrieveRecord(
      UFR_ENTITY,
      ufrId,
      "?$select=book_name,book_ufrtype,book_fiscalyear,book_unfundedamount"
    ),
    webAPI.retrieveMultipleRecords(
      SPEND_PLAN_ENTITY,
      `?$select=book_spendplanid,${MONTHS.map((m) => m.col).join(",")}` +
        `&$filter=_book_unfundedrequest_value eq ${ufrId} and book_rowtype eq ${ROW_TYPE_UFR} and statecode eq 0`
    ),
  ]);
  const plan = plans.entities[0] as ComponentFramework.WebApi.Entity | undefined;
  return {
    ufr: {
      name: (ufr.book_name as string | null) ?? "UFR",
      isState: ufr.book_ufrtype === UFR_TYPE_STATE,
      fiscalYear: parseFiscalYear(
        ufr.book_fiscalyear,
        (ufr[`book_fiscalyear${FV}`] as string | undefined) ?? ""
      ),
      unfunded: toNumber(ufr.book_unfundedamount) ?? 0,
    },
    planId: (plan?.book_spendplanid as string | undefined) ?? null,
    months: MONTHS.map((m) => toNumber(plan?.[m.col])),
  };
}

export const UfrSpendPlanGridApp: React.FC<UfrSpendPlanGridProps> = ({ webAPI, isDisabled, width, ufrId }) => {
  const styles = useStyles();
  const buttons = useButtonStyles();
  const bordered = borderedClass(buttons);
  const id = stripGuid(ufrId);
  const hostWidth = width > 0 ? Math.floor(width) : undefined;

  const [data, setData] = React.useState<Loaded | null>(null);
  const [months, setMonths] = React.useState<Amounts>([]);
  const [busy, setBusy] = React.useState<"loading" | "saving" | null>("loading");
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);

  // Only the newest load may fill the grid (the record can change under the control).
  const loadNumber = React.useRef(0);
  const reload = React.useCallback(async (): Promise<void> => {
    if (!id) return;
    const current = ++loadNumber.current;
    setBusy("loading");
    try {
      const next = await load(webAPI, id);
      if (current !== loadNumber.current) return;
      setData(next);
      setMonths(next.months);
      setError(null);
    } catch (e) {
      if (current !== loadNumber.current) return;
      setError(`Could not load the Spend Plan. ${messageOf(e, "")}`.trim());
    } finally {
      if (current === loadNumber.current) setBusy(null);
    }
  }, [id, webAPI]);

  React.useEffect(() => {
    setData(null);
    setSaved(false);
    void reload();
    return () => {
      loadNumber.current++;
    };
  }, [reload]);

  const shell = (child: React.ReactNode): React.ReactElement => (
    <FluentProvider theme={checkbookTheme}>
      <div className={styles.root} style={hostWidth !== undefined ? { maxWidth: hostWidth } : undefined}>
        {child}
      </div>
    </FluentProvider>
  );
  const errorBanner = error && (
    <div className={mergeClasses(styles.banner, styles.bannerError)} role="alert">
      {error}
    </div>
  );

  if (!id) return shell(<div className={styles.empty}>Save the UFR first to build its Spend Plan.</div>);
  if (!data) return shell(error ? errorBanner : <Spinner label="Loading Spend Plan…" />);

  const { ufr, planId } = data;
  const fiscalYear = ufr.fiscalYear;
  if (!ufr.isState || fiscalYear === null || fiscalYear < MIN_FISCAL_YEAR) {
    return shell(
      <div className={styles.empty}>
        This Spend Plan is for State UFRs of FY {MIN_FISCAL_YEAR} and later.
      </div>
    );
  }

  const canEdit = !isDisabled;
  const open = MONTHS.map((_m, idx) => !monthHasEnded(fiscalYear, idx));
  const dirty = months.some((m, idx) => m !== data.months[idx]);
  const planned = total(months);
  const unplanned = round2(ufr.unfunded - planned);
  const hasPlan = planId !== null && total(data.months) > 0;
  const negative = MONTHS.filter((_m, idx) => (months[idx] ?? 0) < 0).map((m) => m.label);
  const emptyOpen = MONTHS.map((_m, idx) => idx).filter((idx) => open[idx] && months[idx] === null);

  const change = (values: Record<number, number | null>): void => {
    setSaved(false);
    setMonths((prev) => prev.map((m, idx) => (idx in values ? values[idx] : m)));
  };

  /** Splits the unplanned amount equally over the empty open months; leftover cents go to the last. */
  const autoDistribute = (): void => {
    const cents = Math.round(unplanned * 100);
    const base = Math.floor(cents / emptyOpen.length);
    const values: Record<number, number> = {};
    emptyOpen.forEach((idx, i) => {
      const extra = i === emptyOpen.length - 1 ? cents - base * emptyOpen.length : 0;
      values[idx] = (base + extra) / 100;
    });
    change(values);
  };

  const save = async (): Promise<void> => {
    setBusy("saving");
    setError(null);
    setSaved(false);
    const changes: Record<string, unknown> = {};
    MONTHS.forEach((m, idx) => {
      if (months[idx] !== data.months[idx]) changes[m.col] = months[idx];
    });
    try {
      if (planId) {
        await webAPI.updateRecord(SPEND_PLAN_ENTITY, planId, changes);
      } else {
        await webAPI.createRecord(SPEND_PLAN_ENTITY, {
          ...changes,
          "book_UnfundedRequest@odata.bind": `/book_unfundedrequestses(${id})`,
          book_rowtype: ROW_TYPE_UFR,
          book_name: `${ufr.name} - Spend Plan`,
        });
      }
    } catch (e) {
      // The typed amounts stay on screen.
      setError(messageOf(e, "The Spend Plan could not be saved."));
      setBusy(null);
      return;
    }
    setSaved(true);
    await reload();
  };

  return shell(
    <>
      <div className={styles.toolbar}>
        <div className={styles.toolbarTitle}>
          <Text weight="semibold">Spend Plan (FY {fiscalYear})</Text>
          <FundingChips planned={planned} unfunded={ufr.unfunded} />
          {!hasPlan && <span className={styles.notCreatedChip}>Not created yet</span>}
          {dirty && <TagLabel title="These changes are not saved yet">Unsaved changes</TagLabel>}
        </div>
        <div className={styles.toolbarButtons}>
          {canEdit && (
            <>
              <Button
                size="small"
                appearance="subtle"
                className={mergeClasses(styles.toolbarButtonText, bordered, styles.brandButton)}
                icon={<SplitTwoIcon />}
                disabled={busy !== null || emptyOpen.length === 0 || unplanned <= 0}
                title={
                  unplanned <= 0
                    ? "Nothing is unplanned"
                    : emptyOpen.length === 0
                      ? "Clear a month to distribute into it"
                      : `Split ${formatMoney(unplanned)} equally across the empty months`
                }
                onClick={autoDistribute}
              >
                Auto Distribute
              </Button>
              <Button
                size="small"
                appearance="subtle"
                className={mergeClasses(styles.toolbarButtonText, bordered, styles.brandButton)}
                icon={<SaveIcon />}
                disabled={busy !== null || !dirty || negative.length > 0}
                onClick={() => void save()}
              >
                {busy === "saving" ? "Saving…" : "Save"}
              </Button>
              <Button
                size="small"
                appearance="subtle"
                className={mergeClasses(buttons.destructive, bordered)}
                icon={<UndoArrowIcon />}
                disabled={busy !== null || !dirty}
                onClick={() => {
                  setMonths(data.months);
                  setError(null);
                }}
              >
                Discard Changes
              </Button>
            </>
          )}
          <Button
            size="small"
            appearance="subtle"
            className={mergeClasses(styles.toolbarButtonText, bordered)}
            icon={<RefreshIcon />}
            disabled={busy !== null}
            onClick={() => {
              setSaved(false);
              void reload();
            }}
          >
            Refresh
          </Button>
        </div>
      </div>

      {errorBanner}
      {saved && busy === null && (
        <div className={mergeClasses(styles.banner, styles.bannerSuccess)} role="status">
          Spend Plan saved.
        </div>
      )}
      {negative.length > 0 && (
        <div className={mergeClasses(styles.banner, styles.bannerError)} role="alert">
          Amounts must be zero or more. Check {negative.join(", ")}.
        </div>
      )}
      {!hasPlan ? (
        <div className={mergeClasses(styles.banner, styles.bannerWarn)} role="status">
          Enter how the State plans to spend the unfunded amount. This UFR cannot be sent forward until its
          Spend Plan is saved.
        </div>
      ) : (
        unplanned !== 0 && (
          <div className={mergeClasses(styles.banner, styles.bannerWarn)} role="status">
            The Spend Plan is {formatMoney(Math.abs(unplanned))} {unplanned > 0 ? "under" : "over"} the Unfunded
            amount.
          </div>
        )
      )}

      <div className={styles.gridWrap} aria-busy={busy !== null || undefined}>
        {busy !== null && (
          <div className={styles.busyOverlay}>
            <Spinner size="small" label={busy === "saving" ? "Saving Spend Plan…" : "Refreshing Spend Plan…"} />
          </div>
        )}
        <div
          className={styles.scrollContainer}
          style={hostWidth !== undefined ? { maxWidth: Math.max(hostWidth - 16, 240) } : undefined}
        >
          <table className={styles.table} aria-label="Spend Plan">
            <colgroup>
              <col style={{ width: "96px" }} />
              {MONTHS.map((m) => (
                <col key={m.col} style={{ width: "112px" }} />
              ))}
              <col style={{ width: "124px" }} />
            </colgroup>
            <tbody>
              <tr>
                <th scope="col" className={mergeClasses(styles.subHead, styles.subHeadLabel)}>
                  <span className={styles.srOnly}>Row</span>
                </th>
                {MONTHS.map((m) => (
                  <th key={m.col} scope="col" className={styles.subHead}>
                    {m.label}
                  </th>
                ))}
                <th scope="col" className={styles.subHead}>
                  Total
                </th>
              </tr>
              <tr>
                <td className={mergeClasses(styles.cell, styles.labelCell)}>Planned</td>
                {MONTHS.map((m, idx) => (
                  <td key={m.col} className={canEdit && open[idx] ? styles.cellEdit : styles.cell}>
                    {canEdit && open[idx] ? (
                      <GridMoneyInput
                        value={months[idx]}
                        live
                        placeholder=""
                        onCommit={(n) => change({ [idx]: n })}
                        aria-label={`Planned ${m.label}`}
                      />
                    ) : (
                      <MoneyText
                        value={months[idx]}
                        className={open[idx] ? undefined : styles.lockedCell}
                        title={open[idx] ? undefined : "Locked: this month has ended"}
                        trailing={
                          open[idx] ? undefined : (
                            <>
                              <LockIcon className={styles.lockIcon} />
                              <span className={styles.srOnly}>Locked</span>
                            </>
                          )
                        }
                      />
                    )}
                  </td>
                ))}
                <td className={mergeClasses(styles.cell, styles.totalCell)}>
                  <MoneyText value={planned} />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
};
