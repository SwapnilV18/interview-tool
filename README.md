# Codetrial: coding assessment platform

A dark, teal-lit marketing site for a technical hiring product, plus a working
demo of the product itself: a candidate challenge with an in-browser editor,
tests that really run, a scripted pair assistant, and the candidate report,
question library and assessment builder a hiring team would use.

```sh
bun install
bun run dev        # http://localhost:5326 (Vite + the Worker in workerd)
bun run typecheck
bun run build      # dist/client (assets) + dist/coding_assessment/index.js (Worker)
```

## Screens

| Route | What it is |
| --- | --- |
| `/` | Simple Interview Tool home with links to Admin, Assessments, Question library and Candidates |
| `/admin` | Questionnaire admin: total time, number of questions, topics and subtopics (Java, Spring, Angular, React, Database, Kafka, AWS, Design patterns, Architecture), add topics and questions, import questions from a 7-column CSV, generated objective paper, answer key, and a share link for each saved paper |
| `/assessments` | Assessment builder: name, role, any time limit from 3 to 240 minutes, minutes per question, assistant on/off, ordered questions; saved tests with a candidate share link and a "Questions & answers" view for the admin |
| `/assessment/:id` | Candidate code test: name, timer, then per question a code editor with Run tests (JavaScript in the browser, Java 15 on the home server), a multiple choice question, a code review diff, or a text box; submit and answer review |
| `/quiz/:id` | Candidate questionnaire: name, timed objective questions, submit and own-answer review (no score shown to the candidate) |
| `/library` | Question library: search and filters (type, difficulty, skill), preview drawer, add to the draft assessment |
| `/reports` | Candidates: stage tabs, search, sort, your own attempts marked "You" |
| `/reports/:id` | Candidate report: score ring, skill meters, tests, code playback, AI prompt log, integrity signals, notes |
| `/demo` | Sample coding challenge: editor, tests, assistant, timer and submit |
| anything else | 404 |

## Where things live

- Copy, plans, FAQ, assistant lines and image paths: `src/content.ts`. Every image goes through `IMAGES`, so swap in your own photography in `public/images/` from one place. The three images were generated for this template.
- Challenges (statement, starter code, tests, hints), the question library, sample candidates and the leaderboard: `src/data.ts`.
- Questionnaire topics and the objective question bank: `src/questionnaireData.ts`. Builder, live-session helpers and storage hooks: `src/lib/questionnaires.ts`. CSV import parser and row validation: `src/lib/questionCsv.ts`.
- Form rules and scoring shared by the page and the Worker: `src/shared/validate.ts`.
- The test runner for JavaScript: `src/lib/runner.ts`. It runs in a throwaway Web Worker in the browser with a 2.5 s limit. Java questions run on the home server instead: `src/lib/javaRun.ts` calls `POST /api/run/java`, and `server/src/javaRun.js` wraps the code with a test harness and sends it to Piston (Java 15). The Java challenges and their test cases are in `src/shared/java-problems.json`.
- The scripted assistant: `reply` in `src/components/AiPanel.tsx`. It answers from the problem's hints and refuses to write the solution.
- App state (attempts, review decisions and notes, assessments, draft, demo session): `src/lib/store.ts`, saved in localStorage under `codetrial:`. "Reset demo data" in the workspace bar clears it, including custom topics, questionnaires and live rooms.
- The questionnaire admin and the candidate quiz keep state in localStorage and mirror papers to the Worker (`/api/quiz/:id`). Saved papers are published when the Admin page loads or regains focus, so a candidate link opens in any browser or device that can reach the server. The candidate page polls the paper every 1.2 s and sends the local copy again if the server lost it. The Worker store is in memory: it resets when the Worker restarts. For a durable setup, store these maps in D1.
- Assessments work the same way: the Assessments page publishes saved assessments to the server (`/api/assessments/:id`), and on load and focus it reads `GET /api/assessments` to bring in assessments saved in another browser or device. Each saved assessment has a candidate link to `/assessment/:id`. Candidate answers for both questionnaires and assessments stay in the candidate's browser under `codetrial:` (`quiz-sessions`, `assessment-sessions`).
- Tokens (colours, radii, shadows, motion, syntax colours): `src/styles.css`. Components: `src/components/`. Landing sections: `src/sections/`. Pages: `src/pages/`.

## Worker routes

All in `src/worker/index.ts`. Each validates its input and answers JSON. Shared questionnaires and assessments are kept in memory in the Worker.

| Route | Body | Answers |
| --- | --- | --- |
| `GET /api/health` | | `{ ok: true }` |
| `POST /api/attempts/start` | `{ name, email, consent }` | 200 with an attempt id, 422 with field errors |
| `POST /api/attempts` | `{ candidate, problemId, code, passed, total, durationSec, aiPrompts, pastes, tabSwitches }` | 201 with `{ id, score }`, 422 for an unknown challenge or bad fields |
| `POST /api/demo-request` | `{ name, email, company, size, message }` | 200 or 422 |
| `POST /api/signup` | `{ name, email, company, password, terms }` | 201 or 422 |
| `POST /api/invites` | `{ assessment, emails[] }` | 200 with the count, 422 for a bad address or more than 25 |
| `POST /api/subscribe` | `{ email }` | 200 or 422 |
| `PUT /api/quiz/:id` | the questionnaire object | 200 `{ ok: true }`, 400 for a bad id or body |
| `GET /api/quiz/:id` | | 200 `{ questionnaire }`, 404 if unknown |
| `DELETE /api/quiz/:id` | | 200; removes the shared paper |
| `PUT /api/assessments/:id` | the assessment object | 200 `{ ok: true }`, 400 for a bad id or body |
| `GET /api/assessments` | admin key | 200 `{ assessments }`; every shared assessment (home API server) |
| `GET /api/assessments/:id` | | 200 `{ assessment }`, 404 if unknown |
| `DELETE /api/assessments/:id` | | 200; removes the shared assessment |
| anything else under `/api/` | | 404 JSON |

A body that is not a JSON object gets 400.

## Making it real

- Run tests server-side in a sandbox (or keep the browser runner and re-run hidden tests on the server) before trusting a score: today `/api/attempts` scores what the browser reports.
- Store attempts, reviews and assessments in D1 and send invites through your email provider from `/api/invites`.
- Replace `reply` in the assistant with a model call that is told never to write the solution.
- Swap `/api/signup` for Sign in with Freebuff.

## Host on GitHub Pages with a home Postgres server

The static app can run on GitHub Pages. Shared links need an API server, so
run the small API in `server/` on a Linux machine at home, with Postgres in
Docker on a non-default port, and expose it through a Cloudflare Tunnel.

On the home machine (Docker and Docker Compose installed):

```sh
git clone <your repo> interview-tool
cd interview-tool/server
./scripts/setup.sh
```

The script creates `server/.env` with random passwords and ports
(`POSTGRES_PORT=15432`, `API_PORT=18080`, `PISTON_PORT=19000`), starts the
Postgres container (`./scripts/postgres.sh start` starts it alone), builds and
starts the API container, starts the Piston container and installs the Java 15
package in it, and starts the Cloudflare Tunnel container when
`CLOUDFLARE_TUNNEL_TOKEN` is set. It prints the values for the app.

Piston is the Java sandbox for code tests. It needs a privileged Docker
container and a Linux host with cgroup v2 (the default on current Ubuntu and
Debian). It listens on 127.0.0.1 only. The API container reaches it as
`http://piston:2000`; candidate browsers reach it only through
`POST /api/run/java` on the API server, which allows 30 runs a minute per IP.

Cloudflare Tunnel: in Zero Trust > Networks > Tunnels, create a Cloudflared
tunnel, copy the token into `server/.env`, and add a public hostname with the
service URL `http://api:18080`. Run `./scripts/setup.sh` again. The tunnel
needs a domain name added to Cloudflare (a free plan is fine). Then set
`ALLOWED_ORIGINS` in `server/.env` to your Pages site, for example
`https://your-name.github.io`, and restart with `docker compose up -d`.

For the app, copy `.env.example` to `.env.production` at the repo root and set
`VITE_API_URL` (your tunnel address, for example `https://api.example.com`).
Admin pages ask for `ADMIN_USER` and `ADMIN_KEY` from `server/.env`; candidate
links do not. Push to GitHub. The
workflow `.github/workflows/deploy-pages.yml` builds, fills the base path for
the repo and deploys `dist/client` to GitHub Pages. In the repo, set
Settings > Pages > Source to GitHub Actions. The build also writes
`404.html` so deep links such as `/repo/quiz/qn-1` open the right page.

Tables in Postgres: `shared_documents` (questionnaires and assessments by
kind and id), `attempts` (sample challenge attempts), `subscribers` and
`questions` (the imported question bank with its ranks). Candidate answers
stay in the candidate's own browser.

### Rank imported questions with AI, then export the bank

Upload a CSV with the usual 7 columns and no Rank column in Admin > Import CSV.
The app sends the rows to the API server in chunks of 40. The server asks an
AI model for a rank from 1 to 7 for each row that has no rank, and saves every
question in the `questions` table. A row with a Rank value keeps that value.
The page shows the progress, and the new questions join the bank (and the
MGPT test) with their AI ranks. Uploading the same file again updates the
rows; it does not make copies.

To turn on AI ranking, set these in `server/.env`, then run
`./scripts/setup.sh` again. The server uses any OpenAI-compatible chat API:

```sh
LLM_API_KEY=your-key
# OpenAI (defaults):
LLM_API_URL=https://api.openai.com/v1/chat/completions
LLM_MODEL=gpt-4o-mini
# Or Gemini (key from https://aistudio.google.com):
# LLM_API_URL=https://generativelanguage.googleapis.com/v1beta/openai/chat/completions
# LLM_MODEL=gemini-3.5-flash-lite
```

Without `LLM_API_KEY`, an upload with no Rank column is refused with a clear
message. Questions are sent in batches of 20 to the AI, and each failed batch
is tried one more time. API routes:

| Route | Who | What it does |
| --- | --- | --- |
| `GET /api/questions` | anyone | Lists the questions in the database with their ranks |
| `POST /api/questions/import` | admin key | Ranks rows without a rank with AI and saves all rows in the database |
| `GET /api/questions/export` | admin key | All database questions as an 8-column CSV with Rank |
| `PUT /api/mgpt/sessions/:id` | candidate page | Saves one MGPT test session after each answer (live view) |
| `GET /api/mgpt/sessions` | admin key | Up to 50 recent MGPT test sessions for the Admin live view |
| `POST /api/run/java` | candidate page | Runs Java code for one Java question (`questionId`, `code`) in Piston and returns test results |

### Java code tests

Java questions run in Java 15, the Java package that Piston ships. Each Java
question in `src/shared/java-problems.json` has the statement, the starter
code (class `Solution`, one static method), the model solution and the test
cases. The server builds one Java file from a test harness and the candidate
code, and sends it to Piston with a 15 s compile limit, a 4 s run limit and a
256 MB memory limit. Piston runs the job in Isolate, with no network, and
returns compile errors and test results. The candidate sees the Java version
on the question and in the editor header.

To try Java in local dev (`bun run dev`), the dev Worker has no Java sandbox
and answers 503. Put `VITE_API_URL` in
`.env.development.local` to send local runs to the home API server instead.
Python, Angular and React are not set up; the runner only runs Java today
(JavaScript stays in the browser). Database questions are multiple choice.

The MGPT live view in Admin shows each candidate's progress, current question,
score and difficulty rank. The candidate page sends the session to the server
after each answer; the candidate never sees it. In local dev the Worker keeps
the sessions in memory.

"Export question bank" in Admin downloads that CSV. On the other machine,
upload it in Admin > Import CSV (the Rank column is kept), or move the whole
database with a dump:

```sh
# on the home machine
docker compose exec db pg_dump -U interview interview_tool > interview_tool.sql
# on the other machine, from the same server folder
cat interview_tool.sql | docker compose exec -T db psql -U interview interview_tool
```

In local dev the Worker has no AI ranking or database. An import without a
Rank column then falls back to browser-only storage with rank 4.

## Deploy with Freebuff Sites

`deploy.json` already points at the build output. After `bun run build`, deploy it with the `sites_deploy` tool from this directory.
