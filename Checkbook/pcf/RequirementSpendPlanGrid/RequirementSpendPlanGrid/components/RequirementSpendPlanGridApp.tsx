import * as React from "react";
import {
  FluentProvider,
  makeStyles,
  mergeClasses,
  shorthands,
  tokens,
  Button,
  Spinner,
  Text,
} from "@fluentui/react-components";
import {
  CB,
  RefreshIcon,
  borderedClass,
  buttonSize,
  checkbookTheme,
  formatMoney,
  useButtonStyles,
} from "./designSystem";
import {
  FundingChips,
  GridMoneyInput,
  MoneyText,
  UndoArrowIcon,
  SaveIcon,
} from "./dataGrid";

type DataSet = ComponentFramework.PropertyTypes.DataSet;
type WebApi = ComponentFramework.WebApi;

export interface RequirementSpendPlanGridProps {
  dataset: DataSet;
  webAPI: WebApi;
  isDisabled: boolean;
  width: number;
  /** Id of the parent Requirement record (the form's record). */
  requirementId: string | null;
}

/** Property-set aliases declared in ControlManifest.Input.xml. */
const ALIAS = {
  fundedAmount: "fundedAmount",
  fiscalYear: "fiscalYear",
} as const;

const SPEND_PLAN_ENTITY = "book_spendplan";
const REQUIREMENT_ENTITY = "book_requirements";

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

const ROW_TYPE_PLANNED = 0;
const ROW_TYPE_ACTUAL = 1;
/** "ARNG Checkbook - Lock Spend Plan": Yes = the Planned line is read-only here. */
const PLANNED_LOCK_ENV_VAR = "book_ARNGCheckbookLockSpendPlan";
type RowType = typeof ROW_TYPE_PLANNED | typeof ROW_TYPE_ACTUAL;

/** First fiscal year that uses this grid; earlier FYs keep the legacy page. */
const MIN_FISCAL_YEAR = 2027;

/** One Requirement Funding row (one per fiscal year). */
interface RfRow {
  id: string;
  funded: number;
  fiscalYear: number | null;
}

/** A stored book_spendplan row (FY27 Mode-A shape). */
interface SpRecord {
  id: string;
  rfId: string;
  rowType: RowType;
  months: (number | null)[];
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
  // Blue outline button: white fill; text, icon and border take the brand colour (Save).
  brandButton: {
    color: CB.brand,
    ":hover": { color: CB.brand },
    ":hover:active": { color: CB.brand },
  },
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
  // Datagrid (Design Documentation.md §7 "Datagrid"): a compact, spreadsheet-style
  // table, `border-collapse: collapse`. 13px text; editable cells are the grey §6
  // input filling the whole cell, outlined by a 1px `#ddd` border (shared with
  // their neighbours); every other cell is plain white with no border. The
  // header and the narrow label column stay pinned; scrolls both ways.
  scrollContainer: {
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
    maxHeight: "640px",
    overflowX: "auto",
    overflowY: "auto",
  },
  table: {
    width: "100%",
    minWidth: "1540px",
    // Fixed layout + <colgroup>: the width comes from the columns, never from the rows
    // showing (so it stays the same with every section collapsed).
    tableLayout: "fixed",
    borderCollapse: "collapse",
    fontSize: "13px",
    lineHeight: "16px",
    fontVariantNumeric: "tabular-nums",
    "& th": {
      height: "32px",
      minWidth: "112px",
      ...shorthands.padding("0", "6px"),
      verticalAlign: "middle",
      position: "sticky",
      top: 0,
      zIndex: 3,
      backgroundColor: CB.tableHead,
      color: tokens.colorNeutralForeground2,
      fontSize: "11px",
      lineHeight: "16px",
      fontWeight: 700,
      textTransform: "uppercase",
      letterSpacing: "0.05em",
      whiteSpace: "nowrap",
      textAlign: "right",
    },
    "& th:first-child": {
      textAlign: "left",
      left: 0,
      zIndex: 4,
      minWidth: "72px",
      width: "72px",
    },
    "& th:last-child": {
      minWidth: "124px",
    },
  },
  // Non-editable cell: white, no border.
  cell: {
    height: "32px",
    ...shorthands.padding("0", "6px"),
    verticalAlign: "middle",
    whiteSpace: "nowrap",
    textAlign: "right",
    backgroundColor: "#fff",
    border: "none",
  },
  // Editable cell: no padding, the input is the cell. The 1px `#ddd` border is the grid line.
  cellEdit: {
    height: "32px",
    ...shorthands.padding("0"),
    verticalAlign: "middle",
    backgroundColor: "#fff",
    border: "1px solid #ddd",
  },
  // Band label (Planned / Actual / Variance): narrow, pinned left, opaque so
  // month cells do not show through while scrolling.
  labelCell: {
    position: "sticky",
    left: 0,
    zIndex: 1,
    width: "72px",
    minWidth: "72px",
    textAlign: "left",
    color: tokens.colorNeutralForeground2,
    fontWeight: tokens.fontWeightSemibold,
  },
  totalCell: { fontWeight: tokens.fontWeightSemibold },
  // Requirement Funding (one per fiscal year) header row: a full-width band.
  sectionCell: {
    height: "40px",
    ...shorthands.padding("0", "8px"),
    verticalAlign: "middle",
    textAlign: "left",
    backgroundColor: CB.tableHead,
  },
  // Pinned left inside the full-width cell so the title stays visible while the
  // months scroll sideways.
  sectionInner: {
    position: "sticky",
    left: "8px",
    display: "inline-flex",
    alignItems: "center",
    flexWrap: "wrap",
    columnGap: "8px",
    rowGap: "4px",
    maxWidth: "calc(100vw - 80px)",
    fontWeight: tokens.fontWeightSemibold,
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
  varianceOver: {
    color: CB.error,
  },
  varianceUnder: {
    color: tokens.colorNeutralForeground3,
  },
  empty: {
    ...shorthands.padding("16px"),
    color: tokens.colorNeutralForeground3,
  },
});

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

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function num(value: unknown): number {
  return toNumber(value) ?? 0;
}

function formatCurrency(value: number): string {
  return value.toLocaleString(undefined, {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  });
}

function stripGuid(value: unknown): string | null {
  if (typeof value !== "string" || value === "") return null;
  return value.replace(/[{}]/g, "").toLowerCase();
}

function parseFiscalYear(raw: unknown, label: string): number | null {
  const v = toNumber(
    typeof raw === "object" && raw !== null
      ? (raw as { Value?: number }).Value
      : raw
  );
  if (v !== null && v >= 1990 && v <= 2200) return v;
  const m = /(\d{4})/.exec(label);
  return m ? Number(m[1]) : null;
}

const cellKey = (rfId: string, rowType: RowType, monthIdx: number): string =>
  `${rfId}|${rowType}|${monthIdx}`;

const groupKey = (rfId: string, rowType: RowType): string =>
  `${rfId}|${rowType}`;


/** True when the given FY month (0 = Oct … 11 = Sep) is fully past. */
function monthPassed(fiscalYear: number, idx: number): boolean {
  const calYear = idx < 3 ? fiscalYear - 1 : fiscalYear;
  const monthNum = (idx + 9) % 12; // Oct=9 … Sep=8
  return new Date() >= new Date(calYear, monthNum + 1, 1);
}

/** True from the FIRST DAY of the given FY month (the current month counts). Planned locks here. */
function monthStarted(fiscalYear: number, idx: number): boolean {
  const calYear = idx < 3 ? fiscalYear - 1 : fiscalYear;
  const monthNum = (idx + 9) % 12; // Oct=9 … Sep=8
  return new Date() >= new Date(calYear, monthNum, 1);
}

export const RequirementSpendPlanGridApp: React.FC<
  RequirementSpendPlanGridProps
> = (props) => {
  const { dataset, webAPI, isDisabled } = props;
  const styles = useStyles();
  const buttons = useButtonStyles();
  const bordered = borderedClass(buttons);
  const requirementId = props.requirementId
    ? stripGuid(props.requirementId)
    : null;

  // ----- RF rows (one per FY) straight from the bound subgrid dataset -----
  const rfRows = React.useMemo<RfRow[]>(() => {
    return dataset.sortedRecordIds
      .map((id) => {
        const r = dataset.records[id];
        return {
          id: stripGuid(id) ?? id,
          funded: num(r.getValue(ALIAS.fundedAmount)),
          fiscalYear: parseFiscalYear(
            r.getValue(ALIAS.fiscalYear),
            r.getFormattedValue(ALIAS.fiscalYear) || ""
          ),
        };
      })
      .sort((a, b) => (a.fiscalYear ?? 0) - (b.fiscalYear ?? 0));
  }, [dataset.sortedRecordIds, dataset.records]);

  const fy27Rfs = React.useMemo(
    () =>
      rfRows.filter(
        (rf) => rf.fiscalYear !== null && rf.fiscalYear >= MIN_FISCAL_YEAR
      ),
    [rfRows]
  );

  // ----- Server data -----
  const [isNational, setIsNational] = React.useState<boolean | null>(null);
  const [reqName, setReqName] = React.useState<string>("");
  const [spRecords, setSpRecords] = React.useState<SpRecord[] | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [reloadKey, setReloadKey] = React.useState(0);

  React.useEffect(() => {
    if (!requirementId) return;
    let cancelled = false;
    setLoadError(null);
    void (async () => {
      try {
        const req = await webAPI.retrieveRecord(
          REQUIREMENT_ENTITY,
          requirementId,
          "?$select=book_national,book_name"
        );
        if (cancelled) return;
        setIsNational(req.book_national === true);
        setReqName((req.book_name as string) ?? "");
      } catch {
        if (!cancelled) setLoadError("Could not load the Requirement.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [requirementId, webAPI, reloadKey]);

  React.useEffect(() => {
    const rfIds = fy27Rfs.map((r) => r.id);
    if (rfIds.length === 0) {
      setSpRecords([]);
      return;
    }
    let cancelled = false;
    const filter = rfIds
      .map((id) => `_book_requirementfunding_value eq ${id}`)
      .join(" or ");
    const monthCols = MONTHS.map((m) => m.col).join(",");
    const options =
      `?$select=book_spendplanid,_book_requirementfunding_value,book_rowtype,${monthCols}` +
      // book_rowtype 2 = Adjusted: a server-made partner of each Planned row that this grid
      // does not show yet. Leave it out so it is never mistaken for the Planned row.
      `&$filter=(${filter}) and statecode eq 0 and book_rowtype ne null and book_rowtype ne 2`;

    void (async () => {
      try {
        const res = await webAPI.retrieveMultipleRecords(
          SPEND_PLAN_ENTITY,
          options
        );
        if (cancelled) return;
        setSpRecords(
          res.entities.map((e) => ({
            id: e.book_spendplanid as string,
            rfId: stripGuid(e._book_requirementfunding_value) ?? "",
            rowType:
              toNumber(e.book_rowtype) === ROW_TYPE_ACTUAL
                ? ROW_TYPE_ACTUAL
                : ROW_TYPE_PLANNED,
            months: MONTHS.map((m) => toNumber(e[m.col])),
          }))
        );
      } catch {
        if (!cancelled) setLoadError("Could not load existing Spend Plan rows.");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [fy27Rfs, webAPI, reloadKey]);

  const recordMap = React.useMemo(() => {
    const map = new Map<string, SpRecord>();
    (spRecords ?? []).forEach((r) => map.set(groupKey(r.rfId, r.rowType), r));
    return map;
  }, [spRecords]);

  // ----- Edits -----
  const [edits, setEdits] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = React.useState(false);

  const canEdit = !isDisabled && isNational === true;

  const [plannedLocked, setPlannedLocked] = React.useState(false);
  React.useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await webAPI.retrieveMultipleRecords(
          "environmentvariabledefinition",
          `?$select=defaultvalue&$filter=schemaname eq '${PLANNED_LOCK_ENV_VAR}'` +
            "&$expand=environmentvariabledefinition_environmentvariablevalue($select=value)"
        );
        if (cancelled) return;
        const def = res.entities[0];
        const values =
          (def?.environmentvariabledefinition_environmentvariablevalue as
            | { value?: string }[]
            | undefined) ?? [];
        const raw = values.length ? values[0].value : def?.defaultvalue;
        const v = typeof raw === "string" ? raw.trim().toLowerCase() : "";
        setPlannedLocked(v === "true" || v === "yes" || v === "1");
      } catch {
        // Advisory in the UI; SpendPlanValidator is the real gate.
        if (!cancelled) setPlannedLocked(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [webAPI, reloadKey]);

  const storedCell = React.useCallback(
    (rfId: string, rowType: RowType, idx: number): number | null =>
      recordMap.get(groupKey(rfId, rowType))?.months[idx] ?? null,
    [recordMap]
  );

  const effectiveCell = React.useCallback(
    (rfId: string, rowType: RowType, idx: number): number | null => {
      const pending = edits[cellKey(rfId, rowType, idx)];
      if (pending !== undefined) return toNumber(pending);
      return storedCell(rfId, rowType, idx);
    },
    [edits, storedCell]
  );

  const onCellChange = (
    rfId: string,
    rowType: RowType,
    idx: number,
    value: string
  ): void => {
    setSaveSuccess(false);
    setEdits((prev) => ({ ...prev, [cellKey(rfId, rowType, idx)]: value }));
  };

  const hasEdits = React.useMemo(() => {
    return Object.entries(edits).some(([key, value]) => {
      const [rfId, rowType, idx] = key.split("|");
      return (
        toNumber(value) !==
        storedCell(rfId, Number(rowType) as RowType, Number(idx))
      );
    });
  }, [edits, storedCell]);

  const onDiscard = (): void => {
    setEdits({});
    setSaveError(null);
    setSaveSuccess(false);
  };

  const onSave = async (): Promise<void> => {
    if (!hasEdits || saving) return;
    setSaving(true);
    setSaveError(null);
    setSaveSuccess(false);

    const groups = new Map<
      string,
      { rfId: string; rowType: RowType; changes: Record<string, number | null> }
    >();
    for (const [key, value] of Object.entries(edits)) {
      const [rfId, rowTypeStr, idxStr] = key.split("|");
      const rowType = Number(rowTypeStr) as RowType;
      const idx = Number(idxStr);
      const newValue = toNumber(value);
      if (newValue === storedCell(rfId, rowType, idx)) continue;
      const gk = groupKey(rfId, rowType);
      const group = groups.get(gk) ?? { rfId, rowType, changes: {} };
      group.changes[MONTHS[idx].col] = newValue;
      groups.set(gk, group);
    }

    try {
      for (const group of groups.values()) {
        const existing = recordMap.get(groupKey(group.rfId, group.rowType));
        if (existing) {
          await webAPI.updateRecord(
            SPEND_PLAN_ENTITY,
            existing.id,
            group.changes
          );
        } else {
          const fy = fy27Rfs.find((r) => r.id === group.rfId)?.fiscalYear;
          const payload: Record<string, unknown> = {
            ...group.changes,
            // Mode-A rows anchor on the RF (per-FY); PF / state stay empty.
            "book_RequirementFunding@odata.bind": `/book_requirementfundings(${group.rfId})`,
            book_rowtype: group.rowType,
            book_name: `${reqName || "Requirement"} - FY${fy ?? ""} - CM - ${
              group.rowType === ROW_TYPE_ACTUAL ? "Actual" : "Planned"
            }`,
          };
          await webAPI.createRecord(SPEND_PLAN_ENTITY, payload);
        }
      }
      setEdits({});
      setSaveSuccess(true);
      setReloadKey((k) => k + 1);
    } catch (e) {
      setSaveError(
        (e as { message?: string })?.message ??
          "Some Spend Plan rows could not be saved."
      );
    } finally {
      setSaving(false);
    }
  };

  // ----- Derived totals -----
  const bandTotal = React.useCallback(
    (rfId: string, rowType: RowType): number =>
      MONTHS.reduce(
        (acc, _m, idx) => acc + (effectiveCell(rfId, rowType, idx) ?? 0),
        0
      ),
    [effectiveCell]
  );

  // ----- Cells -----
  /** Planned: editable until the first day of its month. Actual: once the month has passed. */
  const cellEditable = (fiscalYear: number, rowType: RowType, idx: number): boolean =>
    canEdit &&
    (rowType === ROW_TYPE_PLANNED
      ? !plannedLocked && !monthStarted(fiscalYear, idx)
      : monthPassed(fiscalYear, idx));

  const monthCell = (
    rfId: string,
    fiscalYear: number,
    rowType: RowType,
    idx: number
  ): React.ReactNode => {
    const passed = monthPassed(fiscalYear, idx);
    // Planned locks on the FIRST DAY of its month; Actual opens once the month has passed.
    const started = monthStarted(fiscalYear, idx);
    const isPlanned = rowType === ROW_TYPE_PLANNED;
    const editable = cellEditable(fiscalYear, rowType, idx);
    if (!editable) {
      const value = effectiveCell(rfId, rowType, idx);
      const locked = isPlanned ? started : !passed;
      // A started month's Planned cell is frozen: show a grey lock to the right of its value.
      if (isPlanned && (started || plannedLocked)) {
        return (
          <MoneyText
            value={value}
            className={styles.lockedCell}
            title={
              plannedLocked
                ? "Locked: Planned is locked by the Checkbook Administrator"
                : "Locked: Planned locks on the first day of the month"
            }
            trailing={
              <>
                <LockIcon className={styles.lockIcon} />
                <span className={styles.srOnly}>Locked</span>
              </>
            }
          />
        );
      }
      return (
        <MoneyText value={value} className={locked ? styles.lockedCell : undefined} />
      );
    }
    return (
      <GridMoneyInput
        value={effectiveCell(rfId, rowType, idx)}
        // live: totals, the Planned/Funded status and Save track every keystroke.
        live
        onCommit={(n) =>
          onCellChange(rfId, rowType, idx, n === null ? "" : String(n))
        }
        aria-label={`${isPlanned ? "Planned" : "Actual"} ${MONTHS[idx].label} FY ${fiscalYear}`}
      />
    );
  };

  const varianceCell = (
    rfId: string,
    fiscalYear: number,
    idx: number
  ): React.ReactNode => {
    const planned = effectiveCell(rfId, ROW_TYPE_PLANNED, idx) ?? 0;
    const actual = effectiveCell(rfId, ROW_TYPE_ACTUAL, idx);
    if (!monthPassed(fiscalYear, idx) || actual === null) return null;
    const variance = actual - planned;
    const cls =
      variance > 0.005
        ? styles.varianceOver
        : variance < -0.005
          ? styles.varianceUnder
          : undefined;
    return <MoneyText value={variance} className={cls} />;
  };

  const bandRows = (rf: RfRow): React.ReactNode => {
    const fy = rf.fiscalYear ?? MIN_FISCAL_YEAR;
    const labelCls = mergeClasses(styles.cell, styles.labelCell);
    const numberRow = (rowType: RowType, label: string): React.ReactNode => (
      <tr>
        <td className={labelCls}>{label}</td>
        {MONTHS.map((_m, idx) => (
          <td
            key={idx}
            className={cellEditable(fy, rowType, idx) ? styles.cellEdit : styles.cell}
          >
            {monthCell(rf.id, fy, rowType, idx)}
          </td>
        ))}
        <td className={mergeClasses(styles.cell, styles.totalCell)}>
          <MoneyText value={bandTotal(rf.id, rowType)} />
        </td>
      </tr>
    );
    return (
      <>
        {numberRow(ROW_TYPE_PLANNED, "Planned")}
        {numberRow(ROW_TYPE_ACTUAL, "Actual")}
        <tr>
          <td className={labelCls}>Variance</td>
          {MONTHS.map((_m, idx) => (
            <td key={idx} className={styles.cell}>
              {varianceCell(rf.id, fy, idx)}
            </td>
          ))}
          <td className={mergeClasses(styles.cell, styles.totalCell)} />
        </tr>
      </>
    );
  };

  const loading = isNational === null || spRecords === null;

  const totalPlanned = fy27Rfs.reduce(
    (acc, rf) => acc + bandTotal(rf.id, ROW_TYPE_PLANNED),
    0
  );
  const totalFunded = fy27Rfs.reduce((acc, rf) => acc + rf.funded, 0);

  return (
    <FluentProvider theme={checkbookTheme}>
      <div className={styles.root} style={{ width: props.width || undefined }}>
        <div className={styles.toolbar}>
          <div className={styles.toolbarTitle}>
            <Text weight="semibold">Spend Plan (Centrally Managed)</Text>
            {!loading && isNational === true && fy27Rfs.length > 0 && (
              <FundingChips planned={totalPlanned} funded={totalFunded} />
            )}
          </div>
          <div className={styles.toolbarButtons}>
            <Button
              size="small"
              appearance="subtle"
              className={mergeClasses(styles.toolbarButtonText, bordered, styles.brandButton)}
              icon={<SaveIcon />}
              disabled={!canEdit || !hasEdits || saving}
              onClick={() => void onSave()}
            >
              {saving ? "Saving…" : "Save"}
            </Button>
            <Button
              size="small"
              appearance="subtle"
              className={mergeClasses(buttons.destructive, bordered)}
              icon={<UndoArrowIcon />}
              disabled={!hasEdits || saving}
              onClick={onDiscard}
            >
              Discard Changes
            </Button>
            <Button
              size="small"
              appearance="subtle"
              className={mergeClasses(styles.toolbarButtonText, bordered)}
              icon={<RefreshIcon />}
              disabled={saving}
              onClick={() => {
                setReloadKey((k) => k + 1);
                dataset.refresh();
              }}
            >
              Refresh
            </Button>
          </div>
        </div>

        {loadError && (
          <div className={`${styles.banner} ${styles.bannerError}`}>
            {loadError}
          </div>
        )}
        {saveError && (
          <div className={`${styles.banner} ${styles.bannerError}`}>
            {saveError}
          </div>
        )}
        {saveSuccess && (
          <div className={`${styles.banner} ${styles.bannerSuccess}`}>
            Spend Plan saved.
          </div>
        )}
        {!loading && isNational === false && (
          <div className={styles.empty}>
            This spend plan is only maintained for Centrally Managed
            requirements. Distributed requirements are planned on their
            Prioritizations or the state rollup.
          </div>
        )}

        {loading ? (
          <Spinner label="Loading Spend Plan…" />
        ) : isNational === false ? null : fy27Rfs.length === 0 ? (
          <div className={styles.empty}>
            No FY{MIN_FISCAL_YEAR}+ Requirement Funding has been created for this
            Requirement yet.
          </div>
        ) : (
          <div className={styles.scrollContainer}>
            <table className={styles.table} aria-label="Spend Plan">
              <colgroup>
                <col style={{ width: "72px" }} />
                {MONTHS.map((m) => (
                  <col key={m.col} style={{ width: "112px" }} />
                ))}
                <col style={{ width: "124px" }} />
              </colgroup>
              <thead>
                <tr>
                  <th>Funding</th>
                  {MONTHS.map((m) => (
                    <th key={m.col}>{m.label}</th>
                  ))}
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {fy27Rfs.map((rf) => {
                  const planned = bandTotal(rf.id, ROW_TYPE_PLANNED);
                  return (
                    <React.Fragment key={rf.id}>
                      <tr>
                        <td
                          className={styles.sectionCell}
                          colSpan={MONTHS.length + 2}
                        >
                          <div className={styles.sectionInner}>
                            <span>FY {rf.fiscalYear}</span>
                            <FundingChips planned={planned} funded={rf.funded} />
                          </div>
                        </td>
                      </tr>
                      {bandRows(rf)}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </FluentProvider>
  );
};
