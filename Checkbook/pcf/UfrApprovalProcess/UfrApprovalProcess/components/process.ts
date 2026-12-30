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
  fcReview: "book_fundcenterreview",
  stateAction: "book_stateaction",
  npmState: "book_npmstaterecommendation",
  npm: "book_npmrecommendation",
  ri: "book_riaction",
  outcome: "book_outcome",
  narrative: "book_outcomenarrative",
  statecode: "statecode",
  stateComment: "book_stateprocessstatecomment",
  npmComment: "book_stateprocessnpmcomment",
} as const;

const TYPE_STATE = 0;
const OUTCOME_DENIED = 2;
const OUTCOME_AWAITING = 3;
const STATE_INPUT = 1;
const STATE_APPROVED = 3;
const NPM_REJECT = 1;
const OPR_NPM_INPUT = 1;
const OPR_ADJUDICATION = 3;

const ADMIN = "Book - Checkbook Administrator";
const FC_ROLES = ["Book - FC Reviewer", "Book - State Administrator", "Book - PEC", ADMIN];
const STATE_ROLES = ["Book - State Approver", "Book - State Administrator", "Book - PEC", ADMIN];
const NPM_ROLES = ["Book - NPM", ADMIN];
const RI_ROLES = ["Book - Resource Integrator", ADMIN];
const ADJUDICATOR_ROLES = ["Book - Budget Executor", ADMIN];
/** Returning a UFR that waits for the NPM. */
const RETURN_STATE_ROLES = ["Book - NPM", "Book - State Administrator", "Book - PEC", ADMIN];

/** A comment asked for in the dialog of a decision and saved with it. */
export interface CommentField {
  /** Dialog title. */
  title: string;
  column: string;
  /** Only these roles are asked. */
  roles: string[];
  required?: boolean;
}

export interface Choice {
  label: string;
  /** go = green check, internal = blue dollar, unfunded = orange crossed dollar,
   *  unfundedStop = red crossed dollar, stop = red X,
   *  concur = orange minus-circle, neutral = plain. */
  tone: "go" | "internal" | "unfunded" | "unfundedStop" | "stop" | "concur" | "neutral";
  patch: Record<string, unknown>;
  /** Shown in a confirmation dialog first. */
  confirm?: string;
  comment?: CommentField;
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
  comment?: CommentField;
}

export interface UfrProcessView {
  steps: Step[];
  /** Index into steps. */
  current: number;
  /** Nothing left to decide. */
  completed: boolean;
  /** Closed as denied: shows the Denied overlay. */
  denied: boolean;
  narrative: string | null;
  /** The other side's comment, for whoever has to act now. */
  comment: { from: string; text: string } | null;
  outcomeLabel: string | null;
  returnAction: ReturnAction | null;
}

// The plugin clears the State's comment when the NPM rejects or the UFR is returned.
const COMMENT_FOR_NPM: CommentField = { title: "Comment for NPM", column: COL.stateComment, roles: STATE_ROLES };
const COMMENT_FOR_STATE: CommentField = { title: "Comment for State", column: COL.npmComment, roles: NPM_ROLES };

const completedStep: Step = { label: "Completed", roles: [], who: "", choices: [] };

const REMOVE_STATE = "This denies and closes the State UFR, and sets the Prioritization's requested amount to its funded amount.";
const REMOVE_NPM =
  "This denies and closes the State UFR, and sets the Prioritization's requested and validated amounts to its funded amount.";

const STATE_STEPS: Step[] = [
  {
    label: "State Input",
    roles: FC_ROLES,
    who: "Only FC Reviewers, State Administrators, PEC or Checkbook Administrators can give the Fund Center review.",
    hint: "Fund Center review. Fill in and save Risk Statement and Justification first. Your choice is a recommendation: the State makes the decision in the next step.",
    choices: [
      { label: "Send Forward", tone: "go", patch: { [COL.fcReview]: 0 } },
      { label: "Remove State UFR", tone: "unfunded", patch: { [COL.fcReview]: 1 } },
      { label: "Remove from NPM UFR", tone: "unfundedStop", patch: { [COL.fcReview]: 2 } },
    ],
  },
  {
    label: "State Approval",
    roles: STATE_ROLES,
    who: "Only State Approvers, State Administrators, PEC or Checkbook Administrators can act for the State.",
    hint: "Fill in and save Unresourced Actions and the Spend Plan before sending forward.",
    choices: [
      { label: "Send Forward", tone: "go", patch: { [COL.stateAction]: 0 }, comment: COMMENT_FOR_NPM },
      { label: "Remove State UFR", tone: "stop", patch: { [COL.stateAction]: 1 }, confirm: REMOVE_STATE },
      { label: "Remove from NPM UFR", tone: "stop", patch: { [COL.stateAction]: 2 }, confirm: REMOVE_NPM },
    ],
  },
  {
    label: "NPM Recommendation",
    roles: NPM_ROLES,
    who: "Only NPMs or Checkbook Administrators can give the NPM recommendation.",
    hint: "Review the State's Spend Plan before deciding. If something is missing, return the UFR to the State.",
    choices: [
      { label: "NPM Accept", tone: "go", patch: { [COL.npmState]: 0 } },
      { label: "Concur / Non-Conduct", tone: "concur", patch: { [COL.npmState]: 2 } },
      {
        label: "Unsubstantiated / Reject",
        tone: "stop",
        patch: { [COL.npmState]: 1 },
        confirm: "This denies and closes the State UFR.",
        comment: COMMENT_FOR_STATE,
      },
    ],
  },
  completedStep,
];

const RI_CLOSES = "This denies and closes the OPR UFR, and sets the same outcome on its State UFRs.";

const OPR_STEPS: Step[] = [
  {
    label: "NPM Input",
    roles: NPM_ROLES,
    who: "Only NPMs or Checkbook Administrators can give the NPM recommendation.",
    hint: "Fill in and save Priority, Risk Statement and Justification first. Every recommendation goes to the RI.",
    choices: [
      { label: "Send for RI Validation", tone: "go", patch: { [COL.npm]: 3 } },
      { label: "Fund Internal to OPR", tone: "internal", patch: { [COL.npm]: 2 } },
      { label: "Validated but Unfunded", tone: "unfunded", patch: { [COL.npm]: 1 } },
      { label: "Unsubstantiated / Reject", tone: "stop", patch: { [COL.npm]: 0 } },
    ],
  },
  {
    label: "RI Validation",
    roles: RI_ROLES,
    who: "Only Resource Integrators or Checkbook Administrators can validate for the RI.",
    choices: [
      { label: "Accept / Send to PPBC-G", tone: "go", patch: { [COL.ri]: 3 } },
      { label: "Fund Internal to OPR", tone: "internal", patch: { [COL.ri]: 2 } },
      { label: "Validated but Unfunded", tone: "unfunded", patch: { [COL.ri]: 1 }, confirm: RI_CLOSES },
      { label: "Unsubstantiated / Reject", tone: "stop", patch: { [COL.ri]: 0 }, confirm: RI_CLOSES },
    ],
  },
  {
    label: "UFR Adjudication",
    roles: ADJUDICATOR_ROLES,
    who: "Only Budget Executors or Checkbook Administrators can adjudicate a UFR.",
    hint: "Fill in and save Outcome Amount and Outcome Narrative first. The outcome also goes to the State UFRs.",
    choices: [
      { label: "Approve / Fully Fund", tone: "go", patch: { [COL.outcome]: 0 } },
      { label: "Approve / Partially Fund", tone: "go", patch: { [COL.outcome]: 1 } },
      { label: "Resource Internally / Engage with State", tone: "neutral", patch: { [COL.outcome]: 4 } },
      {
        label: "Deny / Non-Conduct",
        tone: "stop",
        patch: { [COL.outcome]: OUTCOME_DENIED },
        confirm: "This sets the outcome to Denied on this UFR and its State UFRs.",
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
  const common = {
    narrative: plainText(rec[COL.narrative]),
    comment: null,
    outcomeLabel:
      (rec[`${COL.outcome}@OData.Community.Display.V1.FormattedValue`] as string | undefined) ?? null,
  };

  if (rec[COL.type] === TYPE_STATE) {
    const stage = isNumber(rec[COL.stateProcess]) ? rec[COL.stateProcess] : 1;
    const decided = isNumber(rec[COL.npmState]);
    const denied = inactive || outcomeDenied;
    const npmComment = commentText(rec[COL.npmComment]);
    const withNpm = stage === STATE_APPROVED;
    const received = commentText(rec[withNpm ? COL.stateComment : COL.npmComment]);
    return {
      ...common,
      narrative:
        rec[COL.npmState] === NPM_REJECT && npmComment
          ? [common.narrative, `NPM comment: ${npmComment}`].filter(Boolean).join("\n\n")
          : common.narrative,
      comment:
        denied || decided || !received ? null : { from: withNpm ? "State" : "NPM", text: received },
      steps: STATE_STEPS,
      current: decided ? STATE_STEPS.length - 1 : stage - 1,
      completed: decided,
      denied,
      returnAction:
        denied || decided || stage === 1
          ? null
          : stage === 2
            ? {
                label: "Return to State Input",
                roles: FC_ROLES,
                patch: { [COL.fcReview]: null },
                confirm: "This clears the Fund Center review. The other fields are kept.",
              }
            : {
                label: "Return to State",
                roles: RETURN_STATE_ROLES,
                // NPMs cannot write the State's decision columns; the plugin clears them on this request.
                patch: { [COL.stateProcess]: STATE_INPUT },
                confirm:
                  "This clears the Fund Center review and the State action, so the State goes through its steps again. The other fields and the Spend Plan are kept.",
                comment: { ...COMMENT_FOR_STATE, required: true },
              },
    };
  }

  const stage = isNumber(rec[COL.oprProcess]) ? rec[COL.oprProcess] : OPR_NPM_INPUT;
  const adjudicated =
    stage === OPR_ADJUDICATION && isNumber(rec[COL.outcome]) && rec[COL.outcome] !== OUTCOME_AWAITING;
  return {
    ...common,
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
