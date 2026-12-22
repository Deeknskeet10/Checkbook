import * as React from "react";
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  makeStyles,
} from "@fluentui/react-components";
import { CB, borderedClass, formatMoney, useButtonStyles } from "./designSystem";

/** One new Spend Plan awaiting confirmation: its funding line name and 12 months (Oct-Sep). */
export interface PlanToCreate {
  pfId: string;
  name: string;
  months: number[];
}

// Same layer as the design-system modal: above the grid's sticky cells and the form chrome.
const MODAL_Z = 1000000;

// The design-document modal (designSystem NoteCell): 18px padding, drop shadow instead of
// dimming, 15px semibold title, buttons right-aligned on a full-width row.
const useStyles = makeStyles({
  surface: {
    width: "560px",
    maxWidth: "calc(100vw - 32px)",
    maxHeight: "calc(100vh - 32px)",
    padding: "18px",
    zIndex: MODAL_Z,
    boxShadow: "0 12px 40px rgba(0, 0, 0, 0.30), 0 2px 8px rgba(0, 0, 0, 0.18)",
  },
  backdrop: { backgroundColor: "transparent", zIndex: MODAL_Z },
  title: { fontSize: "15px", lineHeight: "20px", fontWeight: 600 },
  content: { display: "flex", flexDirection: "column", rowGap: "12px", fontSize: "13px" },
  final: { color: CB.error, fontWeight: 700 },
  planName: { fontWeight: 600, marginBottom: "4px" },
  // Month label + amount pairs, 4 per row; amounts right-aligned in tabular figures so
  // the digits line up down each column.
  table: { borderCollapse: "collapse", width: "100%" },
  month: {
    padding: "3px 6px 3px 0",
    textAlign: "left",
    fontWeight: 600,
    color: CB.adornment,
    whiteSpace: "nowrap",
  },
  amount: {
    padding: "3px 16px 3px 0",
    textAlign: "right",
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
  },
  actions: {
    gridColumnStart: 1,
    gridColumnEnd: -1,
    width: "100%",
    flexDirection: "row",
    justifyContent: "flex-end",
  },
});

const MONTH_LABELS = ["Oct", "Nov", "Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep"];
const ROWS = [0, 4, 8]; // Oct-Jan / Feb-May / Jun-Sep

/**
 * Last check before a new Spend Plan is created: Planned is final once saved, so the user
 * sees every month's amount and confirms. Cancel (or Esc / a backdrop click) changes nothing
 * and keeps the typed values.
 */
export const ConfirmCreateDialog: React.FC<{
  plans: PlanToCreate[] | null;
  mountNode: HTMLElement | null;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({ plans, mountNode, onConfirm, onCancel }) => {
  const s = useStyles();
  const bordered = borderedClass(useButtonStyles());
  return (
    <Dialog
      open={plans !== null}
      onOpenChange={(_e, data) => {
        if (!data.open) onCancel();
      }}
    >
      <DialogSurface
        className={s.surface}
        backdrop={{ className: s.backdrop }}
        mountNode={mountNode ?? undefined}
      >
        <DialogBody>
          <DialogTitle className={s.title}>
            Create Spend Plan{plans !== null && plans.length > 1 ? "s" : ""}
          </DialogTitle>
          <DialogContent className={s.content}>
            <div>
              Once created, Planned amount is <b className={s.final}>FINAL</b>. Please confirm the
              plan below:
            </div>
            {(plans ?? []).map((plan) => (
              <div key={plan.pfId}>
                {plans !== null && plans.length > 1 && <div className={s.planName}>{plan.name}</div>}
                <table className={s.table} aria-label={`Planned amounts, ${plan.name}`}>
                  <tbody>
                    {ROWS.map((start) => (
                      <tr key={start}>
                        {[0, 1, 2, 3].map((offset) => {
                          const idx = start + offset;
                          return (
                            <React.Fragment key={idx}>
                              <th scope="row" className={s.month}>
                                {MONTH_LABELS[idx]}
                              </th>
                              <td className={s.amount}>{formatMoney(plan.months[idx] ?? 0)}</td>
                            </React.Fragment>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </DialogContent>
          <DialogActions className={s.actions}>
            <Button appearance="primary" onClick={onConfirm}>
              Confirm and Create
            </Button>
            <Button appearance="secondary" className={bordered} onClick={onCancel}>
              Cancel
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
};
