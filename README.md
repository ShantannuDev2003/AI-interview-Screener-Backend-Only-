# Mini AI Interview Screener (Backend Only)

This is a lightweight Node.js backend that evaluates candidate answers using a ChatGPT-style LLM (OpenAI) and ranks candidates.

Quick start

1. Copy `.env.example` to `.env` and (optionally) set `OPENAI_API_KEY` if you want real LLM evaluations. The project supports a mock mode for offline testing.
2. Install dependencies:

```powershell
cd "c:\Users\ASUS\Desktop\AI interview screener auto"
npm install
```

3. Run (mock mode if you don't have an API key):

```powershell
$env:MOCK_OPENAI = "true"
npm run dev
```

APIs

- `POST /evaluate-answer` - body `{ "text": "Candidate says: <their answer>" }` -> returns JSON `{ score: 1-5, summary: string, improvement: string }`
- `POST /rank-candidates` - body `{ "candidates": ["Candidate says: ...", ...] }` -> returns `{ results: [ { text, score, summary, improvement }, ... ] }` sorted descending by `score`.

Design choices / rationale

- **Node.js + Express**: quick to scaffold, minimal ceremony for a small backend service, and easy to run locally or deploy.
- **OpenAI Chat (ChatGPT)**: requested by the user. It provides strong language understanding for evaluation and concise JSON outputs when prompted. The implementation uses the OpenAI REST endpoint; you can swap the model name in `src/server.js`.
- **Mock mode**: When `MOCK_OPENAI=true` or `OPENAI_API_KEY` is not set, the server returns deterministic mock evaluations so you can test the APIs offline.

Notes

- Make sure you have `OPENAI_API_KEY` in `.env` to use the real LLM.
- The model name is configurable via `OPENAI_MODEL` in `src/server.js`.

**Changes Made**

- **Scaffolded Project:** Created `package.json`, `src/server.js`, `.env.example`, and `.gitignore` to initialize a minimal Node.js project.
- **Implemented APIs:** Added `POST /evaluate-answer` and `POST /rank-candidates` in `src/server.js`. Both endpoints accept JSON and return the exact structure required: `{ score, summary, improvement }` (single) and `{ results: [...] }` (ranked).
- **Mock Mode:** Added `MOCK_OPENAI=true` support so the service can run offline with deterministic mock responses.
- **Tests:** Added `tests/smoke.js` which starts the server in mock or real mode, calls `/`, `/evaluate-answer`, and `/rank-candidates`, prints results, and stops the server.
- **Robustness & Logging:** Improved `src/server.js` to trim and validate `OPENAI_API_KEY`, add clear startup logs indicating whether a real key was detected or mock mode is enabled, and improved OpenAI error handling.
- **Frontend (removed):** A small static frontend was scaffolded initially for convenience, then removed per project requirements to keep this repository backend-only. The README and code were updated accordingly.

**How To Run (Quick)**

- **Install dependencies:**
	```powershell
	cd "c:\Users\ASUS\Desktop\AI interview screener auto"
	npm install
	```
- **Run in mock mode (no key required):**
	```powershell
	$env:MOCK_OPENAI = 'true'
	npm run dev
	```
- **Run with real OpenAI key (recommended for real evaluations):**
	1. Create a `.env` file in the project root with:
		 ```text
		 OPENAI_API_KEY=sk-REPLACE_WITH_YOUR_KEY
		 PORT=3001
		 ```
	2. Start the server (mock must be unset):
		 ```powershell
		 Remove-Item Env:MOCK_OPENAI -ErrorAction SilentlyContinue
		 npm run dev
		 ```

**Run the smoke tests**

- The smoke script starts a server instance, runs the three checks, prints outputs, and stops the server. It respects `MOCK_OPENAI` and `OPENAI_API_KEY`.
	```powershell
	# mock run
	$env:MOCK_OPENAI = 'true'
	node tests/smoke.js

	# real run (if you put key in .env or set $env:OPENAI_API_KEY)
	Remove-Item Env:MOCK_OPENAI -ErrorAction SilentlyContinue
	node tests/smoke.js
	```

**Troubleshooting**

- **Server shows mock responses even though you set the key:** Ensure the server process can see the key. Use the same shell to set `$env:OPENAI_API_KEY` or create a `.env` file and restart the process.
- **`insufficient_quota` from OpenAI:** Add a payment method in the OpenAI dashboard or contact OpenAI support to increase quota. See the `Billing` page on https://platform.openai.com.
- **Port conflicts (`EADDRINUSE`)**: The server defaults to `PORT=3000`. Either stop the other process or set `PORT` to another free port: `$env:PORT = '3001'` before `npm run dev`.
- **Keep keys secure:** Do not paste keys into chat or commit `.env` to git. Revoke any key exposed publicly and create a new one.

# Mini AI Interview Screener — Backend (Step-by-step)

This repository provides a small backend service that evaluates candidate answers and ranks candidates using an LLM (OpenAI Chat). The project is intentionally minimal so you can run and test it locally.

This README contains exact setup steps, how the system works, testing instructions, and troubleshooting guidance.

---

## 1) Quick setup (Windows PowerShell)

1. Open the project directory and install dependencies:

```powershell
cd "c:\Users\ASUS\Desktop\AI interview screener auto"
npm install
```

2. Add your OpenAI key (optional — only required for real LLM calls). Create a `.env` file in the project root:

```powershell
'OPENAI_API_KEY=sk-REPLACE_WITH_YOUR_KEY' | Out-File -Encoding ascii .env
'PORT=3001' | Out-File -Encoding ascii -Append .env
```

Alternatively, set it for the current PowerShell session (won't persist):

```powershell
$env:OPENAI_API_KEY = 'sk-REPLACE_WITH_YOUR_KEY'
```

---

## 2) Run the server

- Mock mode (no key required):

```powershell
$env:MOCK_OPENAI = 'true'
npm run dev
```

- Real OpenAI mode (use your key):

```powershell
Remove-Item Env:MOCK_OPENAI -ErrorAction SilentlyContinue
npm run dev
```

On startup you will see logs that indicate whether the server detected an API key or is running in mock mode.

---

## 3) API endpoints

- POST `/evaluate-answer`
	- Request body: `{ "text": "Candidate says: <their answer>" }`
	- Response: `{ "score": 1-5, "summary": "one-line summary", "improvement": "one suggestion" }`

- POST `/rank-candidates`
	- Request body: `{ "candidates": ["Candidate says: ...", "Candidate says: ..."] }`
	- Response: `{ "results": [ { "text", "score", "summary", "improvement" }, ... ] }` (sorted by `score` descending)

Example PowerShell requests:

```powershell
$body = @{ text = 'Candidate says: I would normalize the database and add indexes.' }
Invoke-RestMethod -Uri 'http://localhost:3001/evaluate-answer' -Method POST -ContentType 'application/json' -Body (ConvertTo-Json $body)

$rank = @{ candidates = @('Candidate says: A','Candidate says: B') }
Invoke-RestMethod -Uri 'http://localhost:3001/rank-candidates' -Method POST -ContentType 'application/json' -Body (ConvertTo-Json $rank)
```

---

## 4) How it works (internals)

- `src/server.js` loads configuration via `dotenv` and initializes an Express server.
- Modes:
	- Mock mode: `MOCK_OPENAI=true` — server returns deterministic mock JSON. Use during development to avoid API usage.
	- Real mode: requires `OPENAI_API_KEY` — server builds a chat prompt and calls OpenAI Chat Completions; it then extracts JSON from the model's text output.
- Prompting: The server sets a system prompt instructing the model to return ONLY a JSON object with keys `score`, `summary`, and `improvement`.
- Parsing: The server extracts the first {...} JSON object from the model response and validates the `score` to be an integer between 1 and 5.

---

## 5) Tests

- `tests/smoke.js` starts a server subprocess, runs three checks (GET `/`, POST `/evaluate-answer`, POST `/rank-candidates`), prints outputs, and stops the server.
- Run the smoke test:

```powershell
# Mock run
$env:MOCK_OPENAI = 'true'
node tests/smoke.js

# Real run (after you set OPENAI_API_KEY)
Remove-Item Env:MOCK_OPENAI -ErrorAction SilentlyContinue
node tests/smoke.js
```

---

## 6) Troubleshooting

- Server still returns mock responses even though you set a key:
	- Ensure the process that starts the server sees `OPENAI_API_KEY`. If you set the key in one shell, spawn the server from that same shell, or create a `.env` file so `dotenv` loads it.
	- Confirm `.env` has no trailing spaces or hidden characters. Run `Get-Content .env` to inspect.

- OpenAI responds with `insufficient_quota`:
	- Add a payment method at https://platform.openai.com/account/billing/overview.
	- Check Usage and Billing in the OpenAI dashboard to confirm account status.

- `EADDRINUSE: address already in use` (port conflict):
	- Stop the other process using the port, or change the port: `$env:PORT='3002'` before `npm run dev`.

- Model output is not valid JSON:
	- Improve the system/user prompt or adjust `extractJSON` logic. The current implementation extracts the first JSON object found inside the model text.

---

## 7) Security & best practices

- Do not commit `.env` or secrets to source control. `.gitignore` already contains `.env`.
- Revoke and rotate keys if they were exposed. Use the OpenAI dashboard to manage keys.
- For production, store secrets in a secure secret manager, not a file.

---

## 8) Development log — what I changed for you

- Implemented endpoints (`/evaluate-answer`, `/rank-candidates`) in `src/server.js`.
- Added `tests/smoke.js` to automate smoke testing.
- Implemented explicit mock mode and improved `OPENAI_API_KEY` detection and logging.
- Added clearer OpenAI error handling and suggested graceful fallbacks.

---

If you want a graceful fallback (return mock when OpenAI fails), say "Yes — add fallback" and I'll implement it.

