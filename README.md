# SurveyHub

Fieldwork dashboard with **automatic live respondent monitoring** for market-research teams. Add a survey link to a project and SurveyHub records opens, not-opened, in-progress, completes, terminates, overquota, security flags and drop-offs on its own. Surveys stay on your external survey platform; SurveyHub tracks them.

Multi-user (Admin, Manager, Company, Employee). Setting up a survey takes three steps and there is nothing to approve.

## The survey flow (three steps, no approval)

```
YOU                                   COMPANY                          RESPONDENTS                 THIS SYSTEM
1. New survey  ─ 4 redirect URLs ───▶ sets them on its platform
   (built by the app, nothing to set)
2.                                    sends its ACTIVE survey link ──▶ you paste it, Save   ─▶ survey goes live by itself
3. Send the MAIN LINK  {base}/s/SH-101 ────────────────────────────▶ open it, fill the survey
                                      its platform redirects to /r ──────────────────────────▶ status updates live, no refresh
```

1. **New survey** (Dashboard → *New survey*): enter the survey name, the company and the completes needed. The survey gets an ID (`SH-101`) and the app builds the **four outcome redirect URLs** (Complete, Terminate, Overquota, Security Terminate) from it, using your public address automatically. Press **Copy message for the company**: one text with all four URLs and instructions, ready to paste into an email. The survey is a **Draft** ("Awaiting company link"): entry links and redirects are ignored until step 2, so nothing is counted by accident.
2. The company sets the URLs on its survey platform and sends you its **active survey link**. Open the survey (**Set up**), paste the link, press **Save link and go live**. The app finds the respondent-ID parameter in the link on its own (`?id=[ID]`, `?rid=`, `{rid}`, ...), checks that the link is reachable (informational: a link that blocks bots still goes live), and the survey becomes **Active**. No review, no approval.
3. The dialog now shows the **main link** `{your address}/s/SH-101`. Send that to respondents. They land on the company's survey with a personal ID added; the open is recorded. When the company's platform redirects to the outcome URL (or posts to `/api/hit`), the respondent's status changes on screen by itself over the live stream: In progress → Completed / Terminated / Overquota / Security, plus counts, LOI and the live monitor. Nobody has to do anything.

If the company later sends a new link, press **Company sent a new link** in the same dialog.

**Public address.** The URLs use `APP_URL` from the server's `.env` if set, otherwise the address you opened SurveyHub on. If that is `localhost` the dialog warns you, because the company's platform cannot reach it. Set `APP_URL=https://surveys.yourcompany.com` once and every URL is right.

**Panels are optional.** If respondents come from a panel company that wants them sent back to its own URLs afterwards, see the next section. Without a panel, respondents see a thank-you page at the end.

**Employees** (role *Employee*) still have **My surveys**: every Active survey appears there, with *Start survey* and live status per attempt.

## Panel companies and their redirect URLs

A **panel company** sends its respondents to us and wants them back afterwards. Each panel gives us its own **Complete, Terminate and Quota Full** URLs (and optionally a Security URL). They are different for every panel, so they are stored **per panel**, once, and reused:

```
PANEL  →  /s/SH-101?panel=acme&rid=[PID]  →  SURVEY PLATFORM  →  /r?pid=SH-101&status=complete&rid=...  →  PANEL's own Complete URL (+ ID)
```

1. **Panels** (admin / project manager): add the company and its redirect URL once. Most panels give just **one URL**: paste it, and we add the outcome as `status=complete|terminate|overquota|security` (or at `[STATUS]`). Separate Complete / Terminate / Quota Full URLs are optional, for panels that give different ones. A URL can contain `[PID]` (also `[RID]`, `{rid}`, `[RESP_ID]`) where the panel wants the respondent's ID; a URL without one gets the ID appended as `?<ID parameter>=<id>` (default `pid`, set per panel).
2. **Pick the panel** on the project (**Edit project**). A repeat request from the same panel needs no new setup: select the same panel again.
3. The survey's **Set up** dialog (step 3, *Fielded through a panel company?*) gives the entry link for that panel (`?panel=<code>`). The code in the link fixes which panel a respondent belongs to, so one survey can be fielded through several panels and each respondent returns to their own.
4. When the survey platform reports an outcome at `/r`, we record it and **redirect the respondent to that panel's matching URL** with their ID. If there is nothing to forward to (no panel, URL not saved yet, employee attempt) they see the neutral thank-you page instead of an error.
5. Only when a panel supplies special URLs for **one project**, enter them under *Project-specific URLs* on that project; they win over the panel's standard URLs for that project only.

Rules worth knowing:

* The redirect target always comes from the saved panel record, never from the request, so `/r` cannot be used as an open redirect. The respondent ID is URL-encoded.
* If a respondent already has a final status, a repeated or conflicting hit is sent back with the outcome we recorded first (a completed respondent is never bounced to the Terminate URL).
* Security falls back to the Terminate URL when a panel has no Security URL.
* A panel in use by projects cannot be deleted; move the projects first. Marking a panel *inactive* only hides it from pickers, and its redirects keep working.
* The `?panel=` code in an entry link is public, so a respondent could change it to another panel's code. It only changes where their own redirect goes; it cannot change any counts.
* `/api/hit` (the admin's test buttons and server postbacks) also returns `redirectTo`, so you can see which panel URL a test respondent would be sent to.

## Roles

| | Administrator | Project manager | Company (client) | Employee |
|---|:-:|:-:|:-:|:-:|
| Create surveys, get redirect URLs, save the company's link | ✓ | ✓ | – | – |
| Take active surveys, see own results | – | – | – | ✓ |
| Dashboard, live monitor, export | all projects | all projects | **own surveys only** (read-only) | – |
| See which employee took a survey | ✓ | ✓ | – | – |
| See survey links and tracking setup | ✓ | ✓ | never | never |
| Edit projects, panels, test traffic | ✓ | ✓ | – | – |
| Delete projects, manage users, audit log, maintenance | ✓ | – | – | – |

The company does not need an account: you give it the redirect URLs and it sends you a link. If you want it to watch its own results, create a *Company* account in **Admin → Users** and assign it the surveys.

Permissions are enforced on the server for every request (`lib/roles.ts` is the one table); the interface just hides what you cannot do. Employees never receive the survey link in the browser: they are sent through the tracked entry link, which records the start and forwards them.

### Prisma checklist

```bash
npm install                 # also runs `prisma generate` (npm run build and typecheck run it too)
npx prisma validate         # needs DATABASE_URL and DIRECT_URL set
npx prisma db push          # or paste prisma/upgrade-panel-redirects.sql into the Supabase SQL editor
```

The Docker image generates the client during `npm run build`. The container does not run migrations: apply the schema change once from your machine (or the SQL editor) before starting the new version.

### Upgrading an existing database

The **draft-first flow** uses one enum value (`DRAFT`): run `prisma/upgrade-draft-flow.sql` on its own in the Supabase SQL editor, or `npx prisma db push`. Without it, "New survey" fails with an enum error. This version adds **no new tables or columns**.

Panel redirects add one table (`Panel`) and a `panelId` column on projects and respondents: run `prisma/upgrade-panel-redirects.sql` (safe to re-run) or `npx prisma db push`. Projects without a panel behave exactly as before.

The columns and role that the earlier approval workflow added are still used (the approval column now just means *Awaiting link* / *Active*). Existing projects stay **Active**, so nothing changes for current fieldwork. If your database predates that, either:

```bash
npx prisma db push                      # from prisma/schema.prisma
```

or paste `prisma/upgrade-approval-workflow.sql` into the Supabase SQL editor (safe to re-run). Then redeploy. Create the Company and Employee accounts in **Admin → Users**.

### Integrity note

Outcome redirects are browser redirects and `/r` is public, as in any redirect-based tracking: someone who knows a survey ID and their own respondent ID could type the Complete URL themselves. If employees are paid per complete, have the survey platform send **server-to-server postbacks** to `/api/hit` with `HIT_SECRET` set instead of (or as well as) browser redirects, and review very short LOIs.

## Deploy with Docker

```bash
cp .env.example .env        # set ADMIN_EMAIL, ADMIN_PASSWORD (or leave empty), TRUST_PROXY
docker compose up -d --build
docker compose logs surveyhub     # shows the generated admin password if you left ADMIN_PASSWORD empty
```

The app listens on `127.0.0.1:3000`. Put a reverse proxy in front for HTTPS (below), then open it and sign in. Users created by an admin must choose their own password at first sign-in.

Everything (accounts, projects, respondents, backups) lives in the `surveyhub-data` volume, mounted at `/data`.

### Reverse proxy

Caddy (automatic HTTPS):

```
surveys.yourcompany.com {
  reverse_proxy 127.0.0.1:3000
}
```

nginx (the live stream needs buffering off):

```nginx
location / {
  proxy_pass http://127.0.0.1:3000;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $remote_addr;
  proxy_set_header X-Forwarded-Proto $scheme;
  proxy_buffering off;          # Server-Sent Events
  proxy_read_timeout 1h;
}
```

Keep `TRUST_PROXY=1` only when the container is reachable through the proxy alone (the compose file binds to localhost for this reason).

## Configuration (`.env`)

| Variable | Purpose |
|---|---|
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | First administrator, created only when no admin exists. Empty password = random one printed once in the log. |
| `SESSION_SECRET` | Signs sign-in cookies. Empty = generated and stored in the data volume. |
| `SESSION_HOURS` | Sign-in lifetime (default 168). |
| `TRUST_PROXY` | `1` to trust `X-Forwarded-*` from your proxy: per-IP rate limits and the `Secure` cookie flag. |
| `COOKIE_SECURE` | Force the `Secure` flag on/off (default: detected from the proxy header). |
| `APP_URL` | Public address used in the links CSV (e.g. `https://surveys.example.com`). Empty = the address of the request. |
| `HIT_SECRET` | If set, `/api/hit` postbacks must send `?key=` or an `x-surveyhub-key` header. |
| `SEED_DEMO` | `1` loads five sample projects on the very first start. |
| `DATA_DIR` | Data folder (`/data` in Docker, `./.data` otherwise). |

## How automatic monitoring works

1. **Create a survey** and save the company's link (see the flow above). Optionally set *Unique links to generate* in **Edit project** (the sample you invite).
2. Send respondents the **main link** `/s/SH-101` (or, with your own IDs, `/s/SH-101?rid=[RESP_ID]`). Each click is logged as an **open**, then the respondent is forwarded to your real survey with the same ID (`?rid=...`, configurable per project; `[RID]` or `{rid}` placeholders in the survey link also work).
3. The company sets the four **end-of-survey redirects** (built for you in step 1) in its survey platform, or uses server postbacks to `/api/hit` with the same query. They record the outcome.
4. Watch **Live monitor**. It updates over a server stream with no refresh.

| Status | How it is detected |
|---|---|
| Not opened | A unique link was generated and nobody clicked it |
| In progress | Opened, no end status yet (running timer shown) |
| Completed / Terminated / Overquota / Security | The survey redirects back to `/r` (or posts to `/api/hit`) |
| Dropped | Opened, then no end status within the project's timeout (default 30 min) |
| Duplicate | Same respondent re-entering or re-finishing; counted once |

LOI is measured automatically (open → complete); an `loi` parameter is optional and wins if sent (values over 120 are read as seconds). Mail scanners and link unfurlers are detected and not counted as opens. Paused or Closed projects do not accept entries. A respondent marked Dropped who later finishes is reclassified.

Completes and terminates can only be known if the survey platform reports them, which nearly all do via an end redirect or a postback.

### Endpoints

| Endpoint | Access | Purpose |
|---|---|---|
| `GET /s/:pid?panel=&rid=` | public | Tracked entry link. Records the open (and the panel), 302 to the survey |
| `GET /r?pid=&status=&rid=&loi=` | public | End-of-survey redirect: records the outcome, then 302 to the panel's URL (thank-you page if none) |
| `GET/POST/DELETE /api/panels…` | admin, manager (delete: admin) | Panel companies and their saved redirect URLs |
| `GET/POST /api/hit` | public, or `HIT_SECRET` | Same as `/r`, JSON response, for server postbacks |
| `GET /api/health` | public | Liveness probe |
| `/api/auth/*`, `/api/users`, `/api/audit` | signed in / admin | Sign-in, password, accounts, audit log |
| `/api/state`, `/api/stream` | signed in | Snapshot and live stream, filtered per account |
| `/api/projects…` | role-based | Projects, respondents, links CSV, respondents CSV |
| `POST /api/surveys` | admin, manager | Step 1: create a survey (returns its ID; the redirect URLs follow from it) |
| `PATCH /api/surveys/:id` | admin, manager | Step 2: save the company's active link; the survey goes live |
| `POST /api/surveys/:id/check` | admin, manager | Re-test that the saved link is reachable |
| `GET /api/config` | signed in | Public address the redirect URLs are built from (`APP_URL`, else the request address) |
| `POST /api/my/start` | employee | Start an active survey; returns the tracked entry path |

`status` accepts `complete|terminate|overquota|security` (or `10|20|30|40`).

## Security

- Passwords: scrypt hashes, minimum 10 characters with a letter and a number.
- Sessions: signed, `HttpOnly`, `SameSite=Lax` cookies. A password reset, role change or deactivation signs that user out everywhere at once.
- Sign-in lockout after 5 failures (15 min), per account and per IP behind a proxy. Same error for unknown email and wrong password.
- Cross-site writes are refused (Origin check). Per-IP rate limits on the public tracking endpoints.
- Every sign-in, failure, account change and project change is recorded in the **audit log** (Admin → Audit log).
- CSV exports neutralise spreadsheet formulas in respondent IDs.
- The last active administrator cannot be deleted, demoted or deactivated.

`/s`, `/r` and (without `HIT_SECRET`) `/api/hit` are public by design: panels and survey platforms call them. Anyone who knows a project ID can post an outcome, as with any redirect-based tracking. Use `HIT_SECRET` for server postbacks, and unique per-respondent IDs.

## Data, backups and restore

State is held in memory and written to the data folder within a second of any change, and again on shutdown (`docker stop` is safe). A dated copy goes to `backups/YYYY-MM-DD/` every 6 hours (last 14 days kept), and **Admin → Maintenance → Back up now** makes one on demand. Copy the backups folder off the server regularly.

Restore: stop the container, copy `auth.json` and `surveyhub.json` from a backup folder into the volume, start again.

```bash
docker compose cp surveyhub:/data/backups ./surveyhub-backups
```

**Test traffic** from *Simulate traffic* or the redirect tester uses IDs starting with `SIM`. Remove all of it, and its effect on the counts, in **Admin → Maintenance → Remove test data**.

### Scale and limits

One server process, one instance (do not run replicas against the same volume). The file store comfortably handles tens of thousands of respondents per project. For much larger fieldwork or multiple instances, replace the functions in `lib/server/db.ts` and `lib/server/users.ts` with a database; the names are the seam.

## Develop

```bash
npm install
SEED_DEMO=1 ADMIN_EMAIL=you@x.com ADMIN_PASSWORD=ChangeMe12345 npm run dev     # http://localhost:3000
npm run typecheck
npm run build && npm start
npm run test:smoke        # end-to-end checks against a running server (needs a fresh DATA_DIR, see the script header)
```

Themes: **Light** and **Black** from the switch in the top bar.

```
app/(app)/            Dashboard (employees: My surveys), live monitor, panels, admin console
components/dashboard/survey-dialog.tsx  The whole setup flow in one dialog (new survey, redirect URLs, company link, main link)
components/employee   Employee dashboard
lib/server/surveys.ts Create a survey, save the company's link (goes live), employee start
lib/server/linkcheck.ts SSRF-guarded link reachability check
app/login/            Sign-in
app/s, app/r          Public tracking endpoints
app/api/*             Auth, users, audit, state, stream, projects, postback, health
lib/roles.ts          The one permission table (server enforces, UI hides)
lib/server/auth.ts    Sessions, request guard, CSRF check, rate limits
lib/server/users.ts   Accounts, password hashing, sign-in lockout, audit log
lib/server/db.ts      Tracking engine and storage
lib/server/persist.ts Atomic writes, shutdown flush, backups
lib/store.ts          Client data layer (live stream, actions)
```


## Speed and troubleshooting

* **Page has no styling (plain black-on-white text, huge icons):** stop the dev server, delete the `.next` folder (`npm run clean`), and start again with `npm run dev`. Global CSS is imported once, in `app/layout.tsx`; do not import `globals.css` anywhere else. If the server renders an error page (database down, Prisma not generated) Next shows its own unstyled error page, so fix the console error first.
* **Prisma errors / "Reconnecting" forever:** run `npx prisma generate` (stop `npm run dev` first on Windows, the engine file is locked while it runs), check `DATABASE_URL` and `DIRECT_URL` in `.env`, then `npx prisma db push`. The dashboard no longer fails when only the `Panel` table is missing; it logs a warning and shows no panels until you run `db push`.

* **Keep the database close.** Every query is a network round trip; a Supabase project in Tokyo adds ~150-250 ms per query when you work from India. Create the project in the nearest region (for India: Mumbai / Singapore).
* **Use the pooler settings** shown in `.env.example` (`connection_limit`, `pool_timeout`, `connect_timeout`). Special characters in the password must be URL-encoded.
* **Run a production build for real use:** `npm run build && npm start`. `npm run dev` recompiles each page on first visit and is much slower.
* **After updating, apply the new indexes once:** `npx prisma db push`.
* `Can't reach database server` / `connection forcibly closed` in the console means the network or the database dropped the connection. On the Supabase free plan check that the project is not **paused**, and that your network allows port 6543. The app keeps running and reconnects on the next request.
* **Respondent links do not depend on the database being fast.** `/s/...` forwards the respondent immediately (from a 10-second cache of the project) and records the open afterwards; `/r` shows the thank-you page immediately and records the outcome afterwards. Both retry (after 1 s, 4 s and 9 s) if the connection drops, and the outcome is written in one transaction, so a finished respondent is not lost and never counted twice.
