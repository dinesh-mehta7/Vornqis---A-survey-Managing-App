export type Status = "Awarded" | "Live" | "Paused" | "Closed";
export type PaymentStatus = "Pending" | "Done";
/** Where a survey is in the setup flow.
 *  DRAFT    = redirect URLs issued to the company, its active link has not arrived yet ("Awaiting company link").
 *  APPROVED = the company's link is saved; the project is Awarded and waits for an explicit start.
 *  PENDING / REJECTED are left over from the old approval workflow; nothing sets them any more. */
export type Approval = "DRAFT" | "PENDING" | "APPROVED" | "REJECTED";
export type DispositionKey = "completes" | "terminates" | "overquota" | "securityTerminates";

export type Project = Record<DispositionKey, number> & {
  id: string;
  name: string;
  client: string;
  status: Status;
  paymentStatus: PaymentStatus;
  expectedPaymentDate: string; // ISO date-only value (YYYY-MM-DD)
  paymentAmount: number;
  target: number;
  estIr: number;      // estimated incidence rate, %
  bidLoi: number;     // quoted length of interview, minutes
  capturedLoi: number; // actual average LOI of completes, minutes
  surveyUrl: string;   // the live survey link respondents are sent to ("" = not tracked yet)
  ridParam: string;    // query parameter that carries the respondent ID into the survey link
  invited: number;     // unique tracked links generated for this project
  timeoutMin: number;  // an opened respondent with no end status after this long is marked Dropped
  approval: Approval;  // DRAFT (awaiting the company's link) → APPROVED (link saved, live and tracked). Automatic.
  /** Panel company this project is fielded through. Its saved redirect URLs are reused. Admin/manager only. */
  panelId?: string | null;
  /** Project-specific URLs the panel supplied for this one project; they win over the panel's standard URLs. Admin/manager only. */
  redirectOverrides?: Partial<Record<"complete" | "terminate" | "overquota" | "security", string>> | null;
};

/** A panel company and its saved end-of-survey redirect URLs (stored once, reused by every project of that panel). */
export interface Panel {
  id: string; name: string; slug: string;
  completeUrl: string; terminateUrl: string; overquotaUrl: string; securityUrl: string;
  /** Query parameter used to append the respondent ID when a URL has no [PID]/[RID] placeholder. */
  idParam: string;
  /** The panel's single redirect URL (most panels give only one); the outcome is added as `?<statusParam>=...` or at [STATUS]. */
  singleUrl: string; statusParam: string;
  active: boolean; projectCount: number;
}

// ── Live monitoring ──
/** Lifecycle of one respondent. "invited" = link generated but never opened; "started" = opened, no end status yet. */
export type RespondentStatus = "invited" | "started" | "completed" | "terminated" | "overquota" | "security" | "dropped";
export interface Respondent {
  rid: string; pid: string; status: RespondentStatus; source: "invite" | "open";
  invitedAt: string | null; openedAt: string | null; endedAt: string | null; loi: number | null; opens: number;
  /** Employee who took this survey (shown to admins and managers only). */
  employee?: string;
}
export type EventType = "invited" | "opened" | "completed" | "terminated" | "overquota" | "security" | "dropped" | "duplicate";
export interface MonitorEvent { id: string; at: string; pid: string; rid: string; type: EventType; loi: number | null; note?: string }
export interface ProjectStats {
  total: number; notOpened: number; opened: number; inProgress: number; completed: number; terminated: number;
  overquota: number; security: number; dropped: number; avgLoi: number; lastAt: string | null;
}
export interface ActivityPoint { t: string; opened: number; ended: number }
export interface Snapshot {
  v: number; at: string; projects: Project[]; stats: Record<string, ProjectStats>;
  activity: Record<string, ActivityPoint[]>; events: MonitorEvent[];
  /** Only present for employees: their own surveys, kept live by the same stream. */
  mine?: EmployeeView;
  /** Admins and managers only: panel companies and their redirect URLs. */
  panels?: Panel[];
}

// ── Employee view ──
/** An approved, live survey an employee may start. The survey link itself is never sent to the browser. */
export interface AvailableSurvey { pid: string; name: string; bidLoi: number; attemptStatus: RespondentStatus | null }
/** One employee's attempt at one survey. Its status is updated by the survey platform's redirect. */
export interface MyAttempt {
  pid: string; name: string; rid: string; status: RespondentStatus;
  invitedAt: string | null; openedAt: string | null; endedAt: string | null; loi: number | null;
}
export interface EmployeeView { available: AvailableSurvey[]; attempts: MyAttempt[] }

export type Tone = "success" | "warning" | "danger";
export interface Notice { tone: Tone; title: string; body: string }
export type RedirectResult = Notice & { code: "ok" | "duplicate" | "invalid"; /** Where the respondent is sent next (panel URL), if one is configured. */ redirectTo?: string };

// ── Accounts ──
/** admin = everything · manager = runs surveys and projects · client = the company: read-only view of its own surveys · employee = takes surveys. */
export type Role = "admin" | "manager" | "client" | "employee";
/** What the browser may see of an account. Password hashes never leave the server. */
export interface User {
  id: string; name: string; email: string; role: Role; active: boolean;
  /** Clients only see these projects. Admins and managers see every project. */
  projectIds: string[];
  /** Set when an admin created or reset the password: the user must choose their own before continuing. */
  mustChange: boolean;
  createdAt: string; lastLoginAt: string | null;
}
export interface AuditEntry { id: string; at: string; actor: string; action: string; detail: string }
