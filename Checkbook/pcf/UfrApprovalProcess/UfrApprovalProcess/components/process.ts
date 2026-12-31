// The FY27+ UFR steps and decisions. Mirrors Plugins/UnfundedRequests/Helpers/UfrProcess.cs, which is
// the authoritative check of roles, order and required fields; this file only decides what to show.
//
// NOTE: the RWG, RCoC, RISC and PPBG-C reviews are left out for now (2026-12-24). They are not in
// book_oprprocess; new values go from 4 onward. To add them, see "Boards left out" in 2027 UFR.md.

export const COL = {
  type: "book_ufrtype",
  fiscalYear: "book_fiscalyear",
  prioritization: "_book_prioritization_value",
  stateProcess: "book_stateprocess",
  oprProcess: "book_oprprocess",
  stateInput: "book_staterecommendation",
  stateAction: "book_stateaction",
  decisionStatus: "book_newstateaction",
  npmState: "book_npmstaterecommendation",
  npm: "book_npmrecommendation",
  ri: "book_riaction",
  outcome: "book_outcome",
  outcomeAmount: "book_outcomeamount",
  narrative: "book_outcomenarrative",
  statecode: "statecode",
  stateComment: "book_stateprocessstatecomment",
  npmComment: "book_stateprocessnpmcomment",
} as const;

const TYPE_STATE = 0;
export const OUTCOME_DENIED = 2;
const OUTCOME_AWAITING = 3;
const STATE_APPROVED = 3;
const NPM_REJECT = 1;
/** book_newstateaction (book_fy27stateaction): 0 Pending, 1 Accepted, 2 Rejected. */
const STATUS_REJECTED = 2;
const STATUS_ACCEPTED = 1;
const STATUS_OPR_COMPLETED = 3;
const OPR_NPM_INPUT = 1;
const OPR_ADJUDICATION = 3;

const ADMIN = "Book - Checkbook Administrator";
const STATE_INPUT_ROLES = ["Book - State PM", "Book - State Administrator", "Book - PEC", ADMIN];
const STATE_ROLES = ["Book - State Approver", "Book - State Administrator", "Book - PEC", ADMIN];
const NPM_ROLES = ["Book - NPM", ADMIN];
const RI_ROLES = ["Book - Resource Integrator", ADMIN];
const ADJUDICATOR_ROLES = ["Book - Budget Executor", ADMIN];

/** A comment asked for in the dialog of a decision and saved with it. */
export interface CommentField {
  /** Dialog title. */
  title: string;
  column: string;
  /** Only these roles are asked. */
  roles: string[];
  required?: boolean;
}

/** A column the plugin needs filled for a decision. Shown and editable in the decision's dialog. */
export interface RequiredField {
  column: string;
  label: string;
  kind: "text" | "richtext" | "number" | "money" | "choice";
  /** Column maximum, in characters. */
  max?: number;
  options?: { value: number; label: string }[];
  /** Editable only while blank. */
  lockedWhenFilled?: boolean;
}

export interface Choice {
  label: string;
  /** go = green check, stop = red X, neutral = plain. */
  tone: "go" | "stop" | "neutral";
  patch: Record<string, unknown>;
  /** Shown in a confirmation dialog first. */
  confirm?: string;
  comment?: CommentField;
  /** Opens the amounts dialog, where the NPM confirms or changes the unfunded amount. */
  confirmAmount?: boolean;
  /** Same columns as Required in UfrProcess.cs. */
  fields?: RequiredField[];
  /** The State UFR's Spend Plan needs an amount. */
  needsSpendPlan?: boolean;
  /** The NPM must have accepted every active State UFR. */
  needsStateUfrs?: boolean;
}

export interface Step {
  label: string;
  roles: string[];
  who: string;
  hint?: string;
  choices: Choice[];
}

export interface ReturnAction {
  label: string;
  roles: string[];
  patch: Record<string, unknown>;
  confirm: string;
}

export interface UfrProcessView {
  steps: Step[];
  /** Index into steps. */
  current: number;
  /** Nothing left to decide. */
  completed: boolean;
  /** Closed as denied: shows the Denied overlay. */
  denied: boolean;
  /** Deactivated without a rejection (usually fully funded): no buttons. */
  closed: boolean;
  narrative: string | null;
  /** The other side's comment, for whoever has to act now. */
  comment: { from: string; text: string } | null;
  /** Result shown once completed or closed. */
  resultText: string | null;
  returnAction: ReturnAction | null;
}

// The plugin clears the State's comment when the NPM rejects or the UFR is reactivated.
const COMMENT_FOR_NPM: CommentField = { title: "Comment for NPM", column: COL.stateComment, roles: STATE_ROLES };
const COMMENT_FOR_STATE: CommentField = { title: "Comment for State", column: COL.npmComment, roles: NPM_ROLES };

const RISK_STATEMENT: RequiredField = {
  column: "book_newriskstatement",
  label: "Risk Statement",
  kind: "richtext",
  max: 2000,
};
const JUSTIFICATION: RequiredField = { column: "book_justification", label: "Justification", kind: "text", max: 2000 };
const UNRESOURCED_ACTIONS: RequiredField = {
  column: "book_unresourcedactions",
  label: "Unresourced Actions",
  kind: "choice",
  // Short names of the choice's labels, only in this dialog.
  options: [
    { value: 0, label: "Reallocate" },
    { value: 1, label: "Accept Risks" },
    { value: 2, label: "Remove" },
  ],
};
// Read-only on the UFR - OPR (New) form: it comes from the Requirement or the ranking.
const PRIORITY: RequiredField = { column: "book_priority", label: "Priority", kind: "number", lockedWhenFilled: true };
const NPM_INPUT = { fields: [PRIORITY, RISK_STATEMENT, JUSTIFICATION], needsStateUfrs: true };
const ADJUDICATION = {
  fields: [
    { column: COL.narrative, label: "Outcome Narrative", kind: "text", max: 250 },
    { column: COL.outcomeAmount, label: "Outcome Amount", kind: "money" },
  ] as RequiredField[],
  needsStateUfrs: true,
};

const completedStep: Step = { label: "Completed", roles: [], who: "", choices: [] };

const REJECT = "This denies and closes the State UFR. The Prioritization's amounts do not change.";

const STATE_STEPS: Step[] = [
  {
    label: "State Input",
    roles: STATE_INPUT_ROLES,
    who: "Only State PMs, State Administrators, PEC or Checkbook Administrators can act at State Input.",
    hint: "Send Forward opens the required fields: Risk Statement and Justification.",
    choices: [
      { label: "Send Forward", tone: "go", patch: { [COL.stateInput]: 0 }, fields: [RISK_STATEMENT, JUSTIFICATION] },
      { label: "Reject", tone: "stop", patch: { [COL.stateInput]: 1 }, confirm: REJECT },
    ],
  },
  {
    label: "State Approval",
    roles: STATE_ROLES,
    who: "Only State Approvers, State Administrators, PEC or Checkbook Administrators can act for the State.",
    hint: "Enter and save the Spend Plan first. Send Forward shows it with Unresourced Actions.",
    choices: [
      {
        label: "Send Forward",
        tone: "go",
        patch: { [COL.stateAction]: 0 },
        fields: [UNRESOURCED_ACTIONS],
        needsSpendPlan: true,
        comment: COMMENT_FOR_NPM,
      },
      { label: "Reject", tone: "stop", patch: { [COL.stateAction]: 1 }, confirm: REJECT },
    ],
  },
  {
    label: "NPM Recommendation",
    roles: NPM_ROLES,
    who: "Only NPMs or Checkbook Administrators can give the NPM recommendation.",
    hint: "Review the State's Spend Plan before deciding. Accept lets you confirm or change the amount you accept.",
    choices: [
      { label: "Accept", tone: "go", patch: { [COL.npmState]: 0 }, confirmAmount: true, needsSpendPlan: true },
      { label: "Reject", tone: "stop", patch: { [COL.npmState]: 1 }, confirm: REJECT, comment: COMMENT_FOR_STATE },
    ],
  },
  completedStep,
];

// Both columns: 3 = Send Forward, 0 = Reject. Values 1 and 2 are FY26 only.
const OPR_REJECT = "This denies and closes the OPR UFR, and sets the same outcome on its State UFRs.";

const OPR_STEPS: Step[] = [
  {
    label: "NPM Input",
    roles: NPM_ROLES,
    who: "Only NPMs or Checkbook Administrators can give the NPM recommendation.",
    hint:
      "Accept or reject every State UFR first. Both choices open the required fields: Priority, Risk Statement and " +
      "Justification. Send Forward goes to the RI, and the NPM amounts are then final.",
    choices: [
      { label: "Send Forward", tone: "go", patch: { [COL.npm]: 3 }, ...NPM_INPUT },
      { label: "Reject", tone: "stop", patch: { [COL.npm]: 0 }, confirm: OPR_REJECT, ...NPM_INPUT },
    ],
  },
  {
    label: "RI Validation",
    roles: RI_ROLES,
    who: "Only Resource Integrators or Checkbook Administrators can validate for the RI.",
    choices: [
      { label: "Send Forward", tone: "go", patch: { [COL.ri]: 3 } },
      { label: "Reject", tone: "stop", patch: { [COL.ri]: 0 }, confirm: OPR_REJECT },
    ],
  },
  {
    label: "UFR Adjudication",
    roles: ADJUDICATOR_ROLES,
    who: "Only Budget Executors or Checkbook Administrators can adjudicate a UFR.",
    hint:
      "Each outcome opens the required fields: Outcome Narrative and Outcome Amount. The amount is the total of the State UFRs' final amounts " +
      "(enter it only when there are no State UFRs). The outcome also goes to the State UFRs.",
    choices: [
      { label: "Approve / Fully Fund", tone: "go", patch: { [COL.outcome]: 0 }, ...ADJUDICATION },
      { label: "Approve / Partially Fund", tone: "go", patch: { [COL.outcome]: 1 }, ...ADJUDICATION },
      {
        label: "Resource Internally / Engage with State",
        tone: "neutral",
        patch: { [COL.outcome]: 4 },
        ...ADJUDICATION,
      },
      {
        label: "Deny / Non-Conduct",
        tone: "stop",
        patch: { [COL.outcome]: OUTCOME_DENIED },
        confirm: "This sets the outcome to Denied on this UFR and its State UFRs.",
        ...ADJUDICATION,
      },
    ],
  },
];


const isNumber = (v: unknown): v is number => typeof v === "number";

/** Plain text of a value that may come from a rich text column. */
function plainText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = new DOMParser().parseFromString(value, "text/html").body.textContent?.trim();
  return text ? text : null;
}

const commentText = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : null;

export const isFy27 = (rec: ComponentFramework.WebApi.Entity): boolean =>
  isNumber(rec[COL.fiscalYear]) || !!rec[COL.prioritization];

/** What to show for a loaded FY27+ UFR. A blank process column reads as the first step. */
export function viewOf(rec: ComponentFramework.WebApi.Entity): UfrProcessView {
  const inactive = rec[COL.statecode] === 1;
  const outcomeDenied = rec[COL.outcome] === OUTCOME_DENIED;
  const formatted = (column: string): string | null =>
    (rec[`${column}@OData.Community.Display.V1.FormattedValue`] as string | undefined) ?? null;
  const narrative = plainText(rec[COL.narrative]);

  if (rec[COL.type] === TYPE_STATE) {
    const stage = isNumber(rec[COL.stateProcess]) ? rec[COL.stateProcess] : 1;
    const denied = outcomeDenied || rec[COL.decisionStatus] === STATUS_REJECTED;
    const oprCompleted = !denied && rec[COL.decisionStatus] === STATUS_OPR_COMPLETED;
    const decided = !denied && (isNumber(rec[COL.npmState]) || oprCompleted);
    const closed = inactive && !denied;
    const npmComment = commentText(rec[COL.npmComment]);
    const withNpm = stage === STATE_APPROVED;
    const received = commentText(rec[withNpm ? COL.stateComment : COL.npmComment]);
    const status = formatted(COL.decisionStatus);
    return {
      narrative:
        rec[COL.npmState] === NPM_REJECT && npmComment
          ? [narrative, `NPM comment: ${npmComment}`].filter(Boolean).join("\n\n")
          : narrative,
      comment:
        denied || decided || closed || !received ? null : { from: withNpm ? "State" : "NPM", text: received },
      resultText:
        status &&
        `State Action: ${status}` +
          (rec[COL.decisionStatus] === STATUS_ACCEPTED ? ". Awaiting the OPR UFR decision." : ""),
      steps: STATE_STEPS,
      current: decided ? STATE_STEPS.length - 1 : stage - 1,
      completed: decided,
      denied,
      closed,
      // Every step only goes forward or rejects. Reactivating a UFR starts it over.
      returnAction: null,
    };
  }

  const stage = isNumber(rec[COL.oprProcess]) ? rec[COL.oprProcess] : OPR_NPM_INPUT;
  const adjudicated =
    stage === OPR_ADJUDICATION && isNumber(rec[COL.outcome]) && rec[COL.outcome] !== OUTCOME_AWAITING;
  const outcome = formatted(COL.outcome);
  return {
    narrative,
    comment: null,
    resultText: outcome && `Outcome: ${outcome}`,
    closed: false,
    steps: OPR_STEPS,
    current: stage - 1,
    completed: adjudicated,
    denied: inactive || (adjudicated && outcomeDenied),
    returnAction:
      inactive || stage === OPR_NPM_INPUT
        ? null
        : {
            label: "Return to NPM Input",
            roles: [ADMIN],
            patch: {
              [COL.npm]: null,
              [COL.ri]: null,
              ...(adjudicated ? { [COL.outcome]: OUTCOME_AWAITING } : {}),
            },
            confirm:
              "This clears the NPM and RI decisions" +
              (adjudicated
                ? ", and sets the outcome back to Awaiting Decision on this UFR and its State UFRs."
                : "."),
          },
  };
}
