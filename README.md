# FIXify

[![License: GPL-3.0](https://img.shields.io/badge/License-GPL--3.0-blue.svg)](https://www.gnu.org/licenses/gpl-3.0.html)
[![CI](https://github.com/utkarsh-1912/Fixify/actions/workflows/ci.yml/badge.svg)](https://github.com/utkarsh-1912/Fixify/actions/workflows/ci.yml)

FIXify is a web workbench for the FIX protocol. It reads session logs, helps find what went wrong, builds test messages, and lets a team share its findings. It is made for integration engineers, support analysts and algorithmic traders.

Logs are analysed in the browser. The few features that need a server or an outside service are listed under [Where data goes](#where-data-goes).

## Tools

| Group | Tool | Address | What it does |
| :--- | :--- | :--- | :--- |
| Sessions | **Logs Processor** | `/` | Open FIX session logs, find gaps, duplicates and errors, and inspect any message tag by tag. |
| Sessions | **Message Comparator** | `/compare` | Compare two messages field by field, or two files as text or order by order. |
| Sessions | **Log Sanitizer** | `/log-sanitizer` | Mask or pseudonymise credentials, IDs, accounts, prices and sizes, keeping messages valid. |
| Investigate | **Latency Dashboard** | `/latency` | Measure order-to-report times and see averages, percentiles and the slowest messages. |
| Investigate | **Multi-Hop Tracker** | `/correlation` | Follow each order across several systems and see where time was spent. |
| Investigate | **Missing Fills** | `/missing-fills` | Reconcile execution reports in a FIX log against your trade blotter. |
| Investigate | **Orders and Sessions** | `/orders` | See where every order in a log ended up, and find gaps, resends and silent periods on the connection. |
| Investigate | **Counterparty Twin** | `/twin` | Learn why a broker or venue rejects orders from past logs, and check an order before you send it. |
| Investigate | **FIX Security Auditor** | `/security-auditor` | Scan logs for exposed credentials, replays, sequence problems and injection, with fixes. |
| Investigate | **Flowchart Maker** | `/flowchart` | Draw a log as a sequence of messages, or build and export your own flowchart. |
| Investigate | **FIXi Interpreter** | `/interpreter` | Ask about FIX fields, messages and your loaded log. Works without an AI key. |
| Build & decode | **FIX Message Generator** | `/payload-generator` | Build any message type from FIX 4.0 to 5.0, whole order scenarios, or deliberately broken tests. |
| Build & decode | **Binary Decoder** | `/binary-decoder` | Decode and encode SBE, FAST and FIX ASCII messages. |
| Build & decode | **FIXatdl Order Forms** | `/atdl` | Parse FIXatdl 1.1 strategy XML, render interactive parameter controls, and generate wire preview. |
| Build & decode | **XML Formatter** | `/xml` | Format, minify, and search XML schemas with developer shortcuts. |
| Build & decode | **Custom FIX Dictionary** | `/custom-dialect` | Upload custom QuickFIX XML dictionaries to map proprietary tags (5000-9999). |
| Build & decode | **FIX Dictionary** | `/fixtags` | Interactive FIX tag and enums specs dictionary explorer. |
| Build & decode | **Code Sandbox** | `/coderunner` | Run FIX parser templates in C++, Python and Java on a code execution service. |
| Desk | **Kanban Tasks** | `/tasks` | Plan work on a Kanban board or list with dependencies, checklists and filters. |
| Desk | **Team Chat** | `/chat` | Encrypted team rooms for sharing messages, logs, and workspace bundles. |
| Desk | **FixDrop Secure Transfer** | `/fixdrop` | Send files and FIX messages between devices: direct, by secure link, nearby, or as an encrypted file. |
| Desk | **Whiteboard** | `/draw` | Sketch message flows and architecture, and share the drawing in Team Chat. |
| Markets | **Live FIX Feed** | `/live-streaming` | Watch a simulated FIX session, or connect to your own WebSocket feed, with gap and latency alerts. |
| Markets | **Global Market Hours** | `/market-hours` | See which of 29 exchanges are open now, with local times, holidays and a day and night globe. |
| Markets | **Multi-Algo Studio** | `/multi-algo` | Test indicator strategies on market data with trading costs, and keep a paper trading ledger. |

A log loaded on the main page is available to every log tool. `Ctrl+K` searches all tools. There are five themes: Light, Dark, Matrix, Midnight and Corporate.

## Getting started

You need [Node.js](https://nodejs.org) 22, the version CI uses.

```bash
git clone https://github.com/utkarsh-1912/Fixify.git
cd Fixify
npm install
npm run build
npm start
```

Then open http://localhost:3000. For development, use `npm run dev` instead of the last two commands.

Chat and FixDrop use the browser's built-in encryption, which works only on `https://` addresses and on `localhost`. To use them from other devices, serve FIXify over HTTPS.

## Settings

All are optional environment variables.

| Variable | Purpose |
| :--- | :--- |
| `GEMINI_API_KEY` | Lets FIXi AI use Google Gemini for everyone on this server. Users can also enter their own key. Without either, the built-in AURA engine answers. |
| `JUDGE0_API_KEY`, `JUDGE0_API_URL` | The code execution service behind the Code Sandbox. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Shared storage for chat and FixDrop. Needed with more than one server process, or on serverless hosting. `KV_REST_API_URL` and `KV_REST_API_TOKEN`, the names Vercel gives a connected Upstash database, work too. |
| `FIXDROP_ICE_SERVERS` | Connection servers for FixDrop's direct transfers, as a JSON list. See [Company networks](#company-networks). |

## Where data goes

| Feature | What leaves the browser |
| :--- | :--- |
| Log, message, XML and dialect tools | Nothing. The last log and your settings are saved in the browser until you clear them. |
| Team Chat | Messages encrypted with AES-256-GCM, using a key made from the room passphrase (PBKDF2-SHA256, 310,000 rounds). The server sees user names, room names and times. |
| FixDrop | Encrypted connection messages and link contents. See below. |
| FIXi AI | Questions, except those about a loaded log, go to the server. They go on to Gemini only if a Gemini key is set up. |
| Code Sandbox | Your code and input, sent to Judge0. |
| Multi-Algo Studio | The symbols you look up, sent to Yahoo Finance by the server. |

There are no analytics, trackers or accounts. The code editor loads from `cdn.jsdelivr.net`.

## FixDrop

FixDrop sends files and text between devices in four ways:

| Way | How it works | Limits |
| :--- | :--- | :--- |
| **Direct** | Browser to browser over WebRTC. The person who opens the room approves each device. | 4 GB per file; both pages stay open |
| **Secure link** | An encrypted bundle waits on the server until it is collected. | 6 MB in total (4 MB with shared storage or on Vercel); 1, 8 or 24 hours; 1, 5, 25 or any number of downloads |
| **Nearby** | The device's own share menu, such as AirDrop, Quick Share or Bluetooth. FixDrop does not encrypt these. | Depends on the device and browser |
| **Encrypted file** | One passphrase-protected `.fixdrop` file for USB or email. | Nothing is uploaded |

**How it is protected**

- **Rooms:** a random 10-character code is stretched into a room ID, which the server sees, and a key, which it does not. All connection messages are encrypted with that key, so the server can't read them or put itself between the devices. The joining device shows a four-digit number for the host to compare before letting it in.
- **Links:** the key is in the part of the link after `#`, which browsers never send to a server. An optional passcode is mixed into the key. Ten wrong tries lock the link, and the contents are deleted after the last allowed download or when the link expires.
- **Checks:** files travel in 1 MB blocks. Each is checked with SHA-256 on arrival, and the whole file's fingerprint must match before it counts as delivered. After a lost connection, a transfer continues from the last good block. The fingerprint is a hash of the block hashes, so it differs from what `sha256sum` shows.
- **Masking:** pasted text and `.log`, `.txt`, `.fix` and `.csv` files can be masked with the Log Sanitizer's rules before sending. It is on by default for credentials and accounts.
- **History:** a record of transfers is kept in the browser and can be exported as CSV.

FixDrop has no user accounts, company sign-in or central audit log.

### Company networks

Direct transfers use public STUN servers by default. Networks that block direct connections need a TURN relay of your own:

```bash
FIXDROP_ICE_SERVERS='[{"urls":"turn:turn.example.com:3478","username":"fixify","credential":"change-me"}]'
```

Every visitor's browser receives this value, so use limited or short-lived credentials. The relay passes on encrypted traffic it can't read. Use `[]` to connect only within the local network.

## Deployment

- **One server process** needs no setup. Chat rooms and FixDrop links are kept in memory and are lost on restart.
- **Vercel** needs storage for links to last: in the project, open Storage, create an Upstash Redis database, connect it and redeploy. Without it, links and chat rooms disappear when Vercel stops an idle process, often within minutes, and FixDrop says so.
- **Several processes or serverless** need shared storage. Any service that speaks the Upstash Redis REST protocol should work, but this has only been tested against a stand-in. Rate limits are still counted per process.
- **Rate limits** use the `X-Forwarded-For` header, so put FIXify behind a proxy that sets it.
- **Health check:** `GET /api/health` returns 200, or 503 when shared storage is set up but can't be reached.
- **Error logs:** API routes write one JSON line per error, without message contents or keys.
- **Security headers**, including the Content Security Policy, are set in `next.config.mjs`.

## Development

| Command | What it does |
| :--- | :--- |
| `npm run dev` | Development server |
| `npm run build`, `npm start` | Production build, and serving it |
| `npm run lint` | ESLint |
| `npm test` | Unit and API tests (Vitest) |
| `npx playwright test` | Browser tests, against the production build. Run `npx playwright install chromium` once first. |
| `npm run check` | Lint, unit tests and build |

```
src/app/          Pages and API routes, one folder per tool
src/components/   Shared interface parts (Workspace, Dialog, Panel, LogSource…)
src/lib/          The logic behind the tools, kept apart from the pages so it can be tested
src/data/FIX/     FIX dictionaries, 4.0 to 5.0 and FIXT 1.1
tests/            Unit and API tests; they import the real code
e2e/              Browser tests
```

CI runs lint, unit tests, the build and the browser tests on pull requests and on pushes to `main`.

## Contributing

Report bugs and ideas in [GitHub Issues](https://github.com/utkarsh-1912/Fixify/issues). For a code change, open a pull request from a branch, with tests for anything that behaves differently.

## License

[GPL-3.0](LICENSE)
