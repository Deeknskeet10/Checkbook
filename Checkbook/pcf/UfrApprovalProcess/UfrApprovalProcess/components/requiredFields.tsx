// What a decision needs, shown in its dialog: columns to fill in, and things kept elsewhere (the
// Spend Plan, the State UFRs) that are only checked. The UnfundedRequestProcess plugin checks it all again.
import * as React from "react";
import { Input, makeStyles, mergeClasses, Select, shorthands, Textarea } from "@fluentui/react-components";
import { formatMoney, MoneyInput, moneyShort } from "./moneyInput";
import { Choice, COL, OUTCOME_DENIED, RequiredField } from "./process";

type WebApi = ComponentFramework.WebApi;
export type FieldValue = string | number | null;
export type FieldValues = Record<string, FieldValue>;

const RED = "#d13438";
/** book_rowtype of a State UFR plan. */
const ROW_TYPE_UFR = 3;
const MONTHS = [
  ["Oct", "book_newoctober"],
  ["Nov", "book_newnovember"],
  ["Dec", "book_newdecember"],
  ["Jan", "book_newjanuary"],
  ["Feb", "book_newfebruary"],
  ["Mar", "book_newmarch"],
  ["Apr", "book_newapril"],
  ["May", "book_newmay"],
  ["Jun", "book_newjune"],
  ["Jul", "book_newjuly"],
  ["Aug", "book_newaugust"],
  ["Sep", "book_newseptember"],
];

export interface Requirements {
  fields: RequiredField[];
  /** As stored, in the form the dialog edits them (rich text as plain text). */
  stored: FieldValues;
  /** Shown but not editable here: column → why. */
  locked: Record<string, string>;
  /** Labels of choice values this control does not know. */
  otherLabels: Record<string, string>;
  /** Undefined = not needed, or could not be read (the plugin still checks). */
  spendPlan?: { total: number; months: { label: string; amount: number }[] };
  /** Names of active State UFRs the NPM has not accepted. Undefined = as above, or there are none. */
  waiting?: string[];
}

// ─── Rich text ───────────────────────────────────────────────────────────────

/** Formatting that a plain text box would lose. */
const FORMATTED = /<(b|strong|i|em|u|s|a|ul|ol|li|table|img|h[1-6]|blockquote|pre|code|figure|sub|sup)[\s>/]|style="[^"]*(color|font|background)/i;

function richToPlain(html: string): string {
  const withBreaks = html.replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr)>/gi, "$&\n");
  const text = new DOMParser().parseFromString(withBreaks, "text/html").body.textContent ?? "";
  return text.replace(/\u00a0/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

function plainToRich(text: string): string {
  const escaped = text.trim().replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return escaped
    .split(/\r?\n/)
    .map((line) => `<p>${line === "" ? "&nbsp;" : line}</p>`)
    .join("");
}

/** The value as it is saved. */
const toColumn = (field: RequiredField, value: FieldValue): FieldValue => {
  if (typeof value !== "string") return value;
  if (value.trim() === "") return null;
  return field.kind === "richtext" ? plainToRich(value) : value.trim();
};

// ─── Loading ─────────────────────────────────────────────────────────────────

/** A check that cannot be read is left to the plugin instead of blocking the dialog. */
async function orUndefined<T>(work: Promise<T>): Promise<T | undefined> {
  try {
    return await work;
  } catch {
    return undefined;
  }
}

async function loadSpendPlan(webAPI: WebApi, ufrId: string): Promise<Requirements["spendPlan"]> {
  const rows = await webAPI.retrieveMultipleRecords(
    "book_spendplan",
    `?$select=${MONTHS.map(([, column]) => column).join(",")}` +
      `&$filter=_book_unfundedrequest_value eq ${ufrId} and book_rowtype eq ${ROW_TYPE_UFR} and statecode eq 0`
  );
  const months = MONTHS.map(([label, column]) => ({
    label,
    amount: rows.entities.reduce((sum, row) => sum + Number(row[column] ?? 0), 0),
  }));
  return {
    total: months.reduce((sum, m) => sum + m.amount, 0),
    months,
  };
}

async function loadStateUfrs(webAPI: WebApi, oprUfrId: string): Promise<ComponentFramework.WebApi.Entity[]> {
  const rows = await webAPI.retrieveMultipleRecords(
    "book_unfundedrequests",
    `?$select=book_name,statecode,${COL.npmState},book_finalunfundedamount` +
      `&$filter=_book_higherlevelufr_value eq ${oprUfrId} and ${COL.type} eq 0&$orderby=book_name asc`
  );
  return rows.entities;
}

/** Reads what `choice` needs from the saved UFR. */
export async function loadRequirements(
  webAPI: WebApi,
  entityName: string,
  ufrId: string,
  choice: Choice
): Promise<Requirements> {
  const fields = choice.fields ?? [];
  const [ufr, spendPlan, children] = await Promise.all([
    fields.length > 0
      ? webAPI.retrieveRecord(entityName, ufrId, `?$select=${fields.map((f) => f.column).join(",")}`)
      : Promise.resolve({} as ComponentFramework.WebApi.Entity),
    choice.needsSpendPlan ? orUndefined(loadSpendPlan(webAPI, ufrId)) : Promise.resolve(undefined),
    choice.needsStateUfrs ? orUndefined(loadStateUfrs(webAPI, ufrId)) : Promise.resolve(undefined),
  ]);

  const result: Requirements = { fields, stored: {}, locked: {}, otherLabels: {}, spendPlan };
  for (const field of fields) {
    const raw = (ufr[field.column] ?? null) as FieldValue;
    result.stored[field.column] = raw;
    if (field.kind === "richtext" && typeof raw === "string") {
      result.stored[field.column] = richToPlain(raw);
      if (FORMATTED.test(raw)) result.locked[field.column] = "This text has formatting. Change it on the form.";
    }
    if (field.kind === "choice" && raw !== null && !field.options?.some((o) => o.value === raw))
      result.otherLabels[field.column] =
        (ufr[`${field.column}@OData.Community.Display.V1.FormattedValue`] as string | undefined) ?? String(raw);
    if (field.lockedWhenFilled && raw !== null) result.locked[field.column] = "";
  }

  if (children && children.length > 0) {
    const active = children.filter((c) => c.statecode === 0);
    result.waiting = active
      .filter((c) => c[COL.npmState] !== 0)
      .map((c) => (c.book_name as string | undefined) ?? "(unnamed)");
    if (COL.outcomeAmount in result.stored) {
      // The plugin saves this total with the Outcome.
      const denied = choice.patch[COL.outcome] === OUTCOME_DENIED;
      result.stored[COL.outcomeAmount] = denied
        ? 0
        : active.reduce((sum, c) => sum + Number(c.book_finalunfundedamount ?? 0), 0);
      result.locked[COL.outcomeAmount] = denied
        ? "0 because the UFR is denied."
        : "The total of the State UFRs' final amounts.";
    }
  }
  return result;
}

// ─── Checking ────────────────────────────────────────────────────────────────

/** Why the field stops the decision, or null. */
function problemOf(req: Requirements, field: RequiredField, value: FieldValue): string | null {
  // Locked formatted text always has content (it may be only an image).
  if (field.column in req.locked) return null;
  if (value === null || (typeof value === "string" && value.trim() === "")) return "Required";
  // Rich text counts its tags toward the column's maximum.
  const length = value === req.stored[field.column] ? 0 : String(toColumn(field, value)).length;
  return field.max !== undefined && length > field.max ? `Too long: ${length} of ${field.max} characters` : null;
}

export const requirementsMet = (req: Requirements, values: FieldValues): boolean =>
  req.fields.every((f) => problemOf(req, f, values[f.column]) === null) &&
  (req.spendPlan === undefined || req.spendPlan.total > 0) &&
  (req.waiting === undefined || req.waiting.length === 0);

/** Only the columns the user changed. */
export function changedColumns(req: Requirements, values: FieldValues): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const field of req.fields) {
    const value = values[field.column];
    if (!(field.column in req.locked) && value !== req.stored[field.column])
      patch[field.column] = toColumn(field, value);
  }
  return patch;
}

// ─── Rendering ───────────────────────────────────────────────────────────────

const useStyles = makeStyles({
  field: { display: "flex", flexDirection: "column", rowGap: "4px" },
  label: { display: "flex", justifyContent: "space-between", columnGap: "8px", fontWeight: 600 },
  red: { color: RED },
  // §6 editable input, 1px like the money box beside it.
  box: {
    width: "100%",
    minWidth: 0,
    backgroundColor: "#f7f7f7",
    ...shorthands.borderColor("transparent"),
    ...shorthands.borderRadius("6px"),
    ":hover": { backgroundColor: "#ffffff" },
    ":focus-within": { backgroundColor: "#ffffff" },
  },
  select: { "& select": { backgroundColor: "#f7f7f7", ...shorthands.borderColor("transparent") } },
  invalid: { ...shorthands.borderColor(`${RED} !important`) },
  invalidSelect: { "& select": { ...shorthands.borderColor(`${RED} !important`) } },
  // About three lines, so several fields fit; the user can drag it taller.
  textarea: { "& textarea": { height: "64px", minHeight: "64px", maxHeight: "240px", fontSize: "13px" } },
  value: { whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: "96px", overflowY: "auto" },
  // §7 table (soft header band, uppercase labels, hairline dividers) with tighter cells: six months fit the dialog.
  months: {
    width: "100%",
    tableLayout: "fixed",
    borderCollapse: "separate",
    borderSpacing: "0",
    "& th": {
      ...shorthands.padding("4px", "6px"),
      backgroundColor: "#f7f7f7",
      color: "#424242",
      fontSize: "11px",
      lineHeight: "16px",
      fontWeight: 700,
      letterSpacing: "0.05em",
      textTransform: "uppercase",
      textAlign: "right",
    },
    "& th:first-child": { ...shorthands.borderRadius("8px", "0", "0", "8px") },
    "& th:last-child": { ...shorthands.borderRadius("0", "8px", "8px", "0") },
    "& td": {
      ...shorthands.padding("6px"),
      ...shorthands.borderBottom("1px", "solid", "#f0f0f0"),
      fontSize: "12px",
      lineHeight: "16px",
      textAlign: "right",
      whiteSpace: "nowrap",
      fontVariantNumeric: "tabular-nums",
    },
  },
  empty: { color: "#616161" },
  note: { color: "#616161", fontSize: "12px", lineHeight: "16px" },
});

const Field: React.FC<{
  label: string;
  problem: string | null;
  /** Right of the label when there is no problem. */
  aside?: React.ReactNode;
  note?: string;
  children: React.ReactNode;
}> = ({
  label,
  problem,
  aside,
  note,
  children,
}) => {
  const s = useStyles();
  return (
    <div className={s.field}>
      <div className={mergeClasses(s.label, problem !== null && s.red)}>
        <span>{label}</span>
        {problem !== null ? <span>{problem}</span> : aside}
      </div>
      {children}
      {note && <span className={s.note}>{note}</span>}
    </div>
  );
};

/** Six months of the plan: names on top, abbreviated amounts below, full amount on hover and for screen readers. */
const MonthTable: React.FC<{ caption: string; months: { label: string; amount: number }[] }> = ({ caption, months }) => {
  const s = useStyles();
  return (
    <table className={s.months} aria-label={caption}>
      <thead>
        <tr>
          {months.map((m) => (
            <th key={m.label} scope="col">
              {m.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        <tr>
          {months.map((m) => (
            <td
              key={m.label}
              title={formatMoney(m.amount)}
              aria-label={formatMoney(m.amount)}
              className={m.amount === 0 ? s.empty : undefined}
            >
              {moneyShort(m.amount)}
            </td>
          ))}
        </tr>
      </tbody>
    </table>
  );
};

const displayOf = (field: RequiredField, value: FieldValue): string =>
  value === null ? "" : field.kind === "money" ? formatMoney(Number(value)) : String(value);

const FieldInput: React.FC<{
  field: RequiredField;
  value: FieldValue;
  invalid: boolean;
  disabled: boolean;
  otherLabel?: string;
  onChange: (value: FieldValue) => void;
}> = ({ field, value, invalid, disabled, otherLabel, onChange }) => {
  const s = useStyles();
  const common = { "aria-label": field.label, "aria-required": true, "aria-invalid": invalid, disabled };
  switch (field.kind) {
    case "money":
      return (
        <MoneyInput
          label={field.label}
          value={value as number | null}
          disabled={disabled}
          invalid={invalid}
          onChange={onChange}
        />
      );
    case "number":
      return (
        <Input
          {...common}
          appearance="outline"
          inputMode="numeric"
          className={mergeClasses(s.box, invalid && s.invalid)}
          value={value === null ? "" : String(value)}
          onChange={(_, data) => {
            const digits = data.value.replace(/\D/g, "").slice(0, 9);
            onChange(digits === "" ? null : Number(digits));
          }}
        />
      );
    case "choice":
      return (
        <Select
          {...common}
          appearance="outline"
          className={mergeClasses(s.select, invalid && s.invalidSelect)}
          value={value === null ? "" : String(value)}
          onChange={(_, data) => onChange(data.value === "" ? null : Number(data.value))}
        >
          <option value="">Select…</option>
          {field.options?.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
          {otherLabel !== undefined && value !== null && !field.options?.some((o) => o.value === value) && (
            <option value={String(value)}>{otherLabel}</option>
          )}
        </Select>
      );
    default:
      return (
        <Textarea
          {...common}
          appearance="outline"
          resize="vertical"
          className={mergeClasses(s.box, s.textarea, invalid && s.invalid)}
          maxLength={field.max}
          value={(value as string | null) ?? ""}
          onChange={(_, data) => onChange(data.value)}
        />
      );
  }
};

export const RequiredFields: React.FC<{
  requirements: Requirements;
  values: FieldValues;
  disabled: boolean;
  /** Where the Spend Plan is entered; the NPM can only wait for the State. */
  spendPlanHelp: string;
  onChange: (column: string, value: FieldValue) => void;
}> = ({ requirements: req, values, disabled, spendPlanHelp, onChange }) => {
  const s = useStyles();
  const { spendPlan, waiting } = req;
  const noPlan = spendPlan !== undefined && spendPlan.total <= 0;
  return (
    <>
      {waiting !== undefined && (
        <Field
          label="State UFRs"
          problem={waiting.length > 0 ? `${waiting.length} waiting for the NPM` : null}
          note={waiting.length > 0 ? "The NPM must accept or reject these in the State UFR list first." : undefined}
        >
          <span className={s.value}>{waiting.length > 0 ? waiting.join("\n") : "The NPM has decided on all of them."}</span>
        </Field>
      )}
      {req.fields.map((field) => {
        const value = values[field.column] ?? null;
        const problem = problemOf(req, field, value);
        return (
          <Field key={field.column} label={field.label} problem={problem} note={req.locked[field.column]}>
            {field.column in req.locked ? (
              <span className={s.value}>{displayOf(field, value)}</span>
            ) : (
              <FieldInput
                field={field}
                value={value}
                invalid={problem !== null}
                disabled={disabled}
                otherLabel={req.otherLabels[field.column]}
                onChange={(next) => onChange(field.column, next)}
              />
            )}
          </Field>
        );
      })}
      {spendPlan !== undefined && (
        <Field
          label="Spend Plan"
          problem={noPlan ? "Required" : null}
          aside={<span title={formatMoney(spendPlan.total)}>Total {moneyShort(spendPlan.total)}</span>}
          note={noPlan ? spendPlanHelp : undefined}
        >
          {noPlan ? (
            <span className={mergeClasses(s.value, s.red)}>No amounts saved</span>
          ) : (
            <>
              <MonthTable caption="Spend Plan, October to March" months={spendPlan.months.slice(0, 6)} />
              <MonthTable caption="Spend Plan, April to September" months={spendPlan.months.slice(6)} />
            </>
          )}
        </Field>
      )}
    </>
  );
};
