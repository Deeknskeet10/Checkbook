import * as React from "react";
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Select,
  Spinner,
  makeStyles,
  mergeClasses,
} from "@fluentui/react-components";
import { CB, borderedClass, formatMoney, useButtonStyles } from "./designSystem";
import {
  HistoryChange,
  HistoryError,
  HistoryLine,
  HistoryResult,
  MAX_SAVES,
  loadSpendPlanHistory,
} from "./spendPlanHistory";

/** History: a clock with a rewind arrow. Checkbook line icon (§10), neutral grey. */
export const HistoryIcon: React.FC = () => (
  <svg
    width={20}
    height={20}
    viewBox="0 0 640 640"
    fill="none"
    stroke={CB.iconNeutral}
    strokeWidth={56}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path d="M128 192 A224 224 0 1 1 96 320" />
    <path d="M112 80 V200 H232" />
    <path d="M320 208 V320 L400 368" />
  </svg>
);

// Same layer and surface as confirmCreateDialog.
const MODAL_Z = 1000000;

const useStyles = makeStyles({
  surface: {
    width: "920px",
    maxWidth: "calc(100vw - 32px)",
    maxHeight: "calc(100vh - 32px)",
    padding: "18px",
    zIndex: MODAL_Z,
    boxShadow: "0 12px 40px rgba(0, 0, 0, 0.30), 0 2px 8px rgba(0, 0, 0, 0.18)",
  },
  backdrop: { backgroundColor: "transparent", zIndex: MODAL_Z },
  title: { fontSize: "15px", lineHeight: "20px", fontWeight: 600 },
  content: { display: "flex", flexDirection: "column", rowGap: "10px", fontSize: "13px" },
  filters: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px 20px" },
  filter: { display: "inline-flex", alignItems: "center", columnGap: "8px" },
  filterLabel: { fontSize: "12px", fontWeight: 600, color: "#424242" },
  muted: { color: CB.adornment },
  scroll: { maxHeight: "360px", overflow: "auto" },
  table: { borderCollapse: "collapse", width: "100%", minWidth: "760px" },
  head: {
    position: "sticky",
    top: 0,
    zIndex: 1,
    height: "40px",
    padding: "0 12px",
    backgroundColor: CB.tableHead,
    color: "#424242",
    fontSize: "11px",
    lineHeight: "16px",
    fontWeight: 700,
    letterSpacing: ".05em",
    textTransform: "uppercase",
    textAlign: "left",
    whiteSpace: "nowrap",
  },
  cell: {
    padding: "8px 12px",
    borderBottom: `1px solid ${CB.rowLine}`,
    textAlign: "left",
    verticalAlign: "middle",
  },
  noWrap: { whiteSpace: "nowrap" },
  num: { textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
  state: { padding: "24px 12px", textAlign: "center", color: CB.adornment },
  error: { padding: "12px", color: CB.badgeError },
  actions: {
    gridColumnStart: 1,
    gridColumnEnd: -1,
    width: "100%",
    flexDirection: "row",
    justifyContent: "flex-end",
  },
});

const LINE_LABEL: Record<HistoryLine, string> = {
  adjusted: "Planned Adjustments",
  actual: "Actual",
};

const formatWhen = (iso: string): string =>
  new Date(iso).toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });

const signed = (n: number): string => `${n > 0 ? "+" : ""}${formatMoney(n)}`;

/**
 * Read-only history of one funding line's Planned Adjustments and Actual, from the Dataverse
 * audit log. Newest first; filter by month to see an adjustment beside the Actual it preceded.
 * Mount it to open it; it loads once.
 */
export const HistoryDialog: React.FC<{
  clientUrl: string;
  pfId: string;
  name: string;
  /** The 12 FY months, Oct-Sep. */
  months: { label: string; col: string }[];
  mountNode: HTMLElement | null;
  onClose: () => void;
}> = ({ clientUrl, pfId, name, months, mountNode, onClose }) => {
  const s = useStyles();
  const bordered = borderedClass(useButtonStyles());
  const [result, setResult] = React.useState<HistoryResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [line, setLine] = React.useState<HistoryLine | "">("");
  const [month, setMonth] = React.useState("");

  React.useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const loaded = await loadSpendPlanHistory(clientUrl, pfId, months.map((m) => m.col));
        if (!cancelled) setResult(loaded);
      } catch (e) {
        if (cancelled) return;
        setError(
          e instanceof HistoryError && e.status === 403
            ? "You do not have permission to view the audit history. Ask a System Administrator for access."
            : "Could not load the history. Close this window and try again."
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [clientUrl, pfId, months]);

  const shown = (result?.changes ?? []).filter(
    (c) => (line === "" || c.line === line) && (month === "" || c.monthIdx === Number(month))
  );

  const blank = <span className={s.muted}>(blank)</span>;
  const row = (c: HistoryChange): React.ReactNode => {
    // The amounts Planned Adjustments start with are a copy of Planned, not an adjustment.
    const start = c.created && c.line === "adjusted";
    return (
      <tr key={c.key}>
        <td className={mergeClasses(s.cell, s.noWrap)}>{formatWhen(c.when)}</td>
        <td className={s.cell}>{c.who}</td>
        <td className={mergeClasses(s.cell, s.noWrap)}>{LINE_LABEL[c.line]}</td>
        <td className={s.cell}>{months[c.monthIdx].label}</td>
        <td className={mergeClasses(s.cell, s.num)}>
          {start ? (
            <span className={s.muted}>Starting amount</span>
          ) : c.from === null ? (
            blank
          ) : (
            formatMoney(c.from)
          )}
        </td>
        <td className={mergeClasses(s.cell, s.num)}>
          {c.to === null ? blank : formatMoney(c.to)}
        </td>
        <td className={mergeClasses(s.cell, s.num)}>
          {start ? "" : signed((c.to ?? 0) - (c.from ?? 0))}
        </td>
      </tr>
    );
  };

  return (
    <Dialog
      open
      onOpenChange={(_e, data) => {
        if (!data.open) onClose();
      }}
    >
      <DialogSurface
        className={s.surface}
        backdrop={{ className: s.backdrop }}
        mountNode={mountNode ?? undefined}
      >
        <DialogBody>
          <DialogTitle className={s.title}>Spend Plan History: {name}</DialogTitle>
          <DialogContent className={s.content}>
            <div className={s.muted}>
              Saved changes to Planned Adjustments and Actual, newest first.
            </div>
            {error !== null ? (
              <div className={s.error} role="alert">
                {error}
              </div>
            ) : result === null ? (
              <Spinner size="small" label="Loading history…" />
            ) : (
              <>
                <div className={s.filters}>
                  <label className={s.filter}>
                    <span className={s.filterLabel}>Month</span>
                    <Select value={month} onChange={(_e, d) => setMonth(d.value)}>
                      <option value="">All months</option>
                      {months.map((m, idx) => (
                        <option key={m.col} value={String(idx)}>
                          {m.label}
                        </option>
                      ))}
                    </Select>
                  </label>
                  <label className={s.filter}>
                    <span className={s.filterLabel}>Line</span>
                    <Select
                      value={line}
                      onChange={(_e, d) => setLine(d.value as HistoryLine | "")}
                    >
                      <option value="">All lines</option>
                      <option value="adjusted">{LINE_LABEL.adjusted}</option>
                      <option value="actual">{LINE_LABEL.actual}</option>
                    </Select>
                  </label>
                </div>
                {shown.length === 0 ? (
                  <div className={s.state}>
                    {result.changes.length === 0
                      ? "No changes are recorded. Only changes saved while auditing is on appear here."
                      : "No changes match these filters."}
                  </div>
                ) : (
                  <div className={s.scroll} tabIndex={0} role="region" aria-label="Spend Plan history">
                    <table className={s.table}>
                      <thead>
                        <tr>
                          {["Date", "Changed By", "Line", "Month"].map((h) => (
                            <th key={h} scope="col" className={s.head}>
                              {h}
                            </th>
                          ))}
                          {["From", "To", "Difference"].map((h) => (
                            <th key={h} scope="col" className={mergeClasses(s.head, s.num)}>
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>{shown.map(row)}</tbody>
                    </table>
                  </div>
                )}
                {result.truncated && (
                  <div className={s.muted}>
                    Showing the latest {MAX_SAVES} saves. Older changes are in the audit log.
                  </div>
                )}
              </>
            )}
          </DialogContent>
          <DialogActions className={s.actions}>
            <Button appearance="secondary" className={bordered} onClick={onClose}>
              Close
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
};
