# S1: brain viewer security check (www.fuad24k.com)

Date: 21 Dec 2026. Branch `alex/brain-security`, cut from `origin/main` at `744e17e`. State: implemented and locally
verified (unit tests, Vercel's own router, a real browser against the real handlers). Not deployed; nothing on Vercel
was touched.

**Verdict.** Nobody can read the brain from the public files: the bundle is AES-256-GCM under a random 256-bit key
that is not in the repo, and the history is clean. Live, every brain route refused access without a session. The real
weak point is the **5-character password**: the only barrier is a ~30-bit secret, and the rate limit sits in memory
on each serverless instance. I fixed four code holes. The password and a durable rate limit need Fuad or the PC
(see `decision_needed`).

## head

- Base `744e17e` (checked: `git rev-parse --short HEAD` printed `744e17e`).
- `6a48da3` Brain login: fail closed on pass.bin, cookie only to /api/brain, IPv6 /64 and instance-wide rate limit
- `98f578b` Brain viewer headers on every path that serves it, including /brain.html/
- `9770b52` Viewer XSS test: Markdown payloads never become markup, handlers or script links
- plus the commit that adds this file.
- The live site runs exactly the base code: `git diff public/jets-2026 HEAD -- api vercel.json src/gate.ts src/brain
  brain.html tools` on the base was empty, and the live asset names (`brain-DBvthNiQ.js`, `main-DyO63w_F.js`) match a
  local build.

## Checks

### 1. Offline attack on the public files: **safe** (residual risks under decision_needed D1, D3)

| What | Finding | Evidence |
|---|---|---|
| Cipher, mode | AES-256-GCM with AAD (`FBR1` / `FBP1`); the 16-byte tag is checked before anything is used | `api/_brain.js` `brain()` and `passHash()`; `tools/brain-bundle.mjs:57-62` |
| Key size, source | 32 random bytes from `randomBytes`, **not derived from the password**; HKDF-SHA256 gives separate subkeys for data, pass and session | `tools/brain-keys.mjs:27`, `api/_brain.js` `subkey()` |
| IV / nonce | 96-bit random per seal; brain.bin and pass.bin use different subkeys, so even a repeated IV across files would not matter | `out/tmp/offline.mjs`: brain.bin IV `2bc9ebe7d9460e50975a5f5f`, pass.bin IV `e898d617468f86a33db2b7a4` |
| Ciphertext | 3,031,419 bytes, entropy 7.9999 bits/byte; tags refuse wrong keys ("Unsupported state or unable to authenticate data") | `node out/tmp/offline.mjs brain/brain.bin brain/pass.bin` |
| KDF | scrypt N=2^15, r=8, p=1, 16-byte salt. The hash is never public: it lives only sealed in pass.bin and in the Vercel env | `tools/brain-pass.mjs:28-31` |
| What pass.bin reveals | Only its length: 86 bytes of plaintext = exactly the fixed `scrypt$32768$8$1$<salt>$<hash>` format. Nothing about the password | offline.mjs output: `pass.bin plaintext length 86 ... is 86` |
| jets-2026 history | 6 commits. brain.bin was published once (blob `97503301`), pass.bin once (blob `29483d1f`); both are identical to the current local files. No older bundle | `git log --all --stat` on the read-only clone in `out/tmp/public-repo` |
| Secrets in history | 90 text blobs across every public commit scanned for keys, scrypt hashes, secret names, private keys, tokens, emails, phone numbers and plain brain text. Hits: only the public contact email `fuad@tigotek.net` in index.html and file names in code. No key, no hash, no plain text | `node out/tmp/scan-history.mjs out/tmp/public-repo`; same scan of the local repo (196 blobs): same result |
| Refs and forks | `git ls-remote`: only `main` and `jets-2026`, no pull refs. GitHub API forks: `[]` | `curl https://api.github.com/repos/fuad24k/dummy_test/forks` returned 200, `[]` |
| Cost to guess | Offline: impossible without the key (2^256 keys; the password does not unlock the file). Online: 62^5 = 916,132,832 passwords (29.8 bits), 458M guesses on average. At 10/s: 530 days; 100/s: 53 days; 1000/s: 5.3 days | offline.mjs output |

### 2. Online attack on the live login

| What | Verdict | Severity | Evidence |
|---|---|---|---|
| Rate limit per address | **fixed** (was open) | medium | Before: the key was the full client address, so anyone holding an IPv6 /64 (every home line and VPS) got 2^64 fresh 8-try buckets. Now a /64 is one bucket. `tests/security/rate-limit.test.mjs` "IPv6: rotating addresses inside one /64": before the fix `401 !== 429`, after: pass |
| Global limit | **fixed** for one instance; **open** across instances | high (with D1) | Before: none. Now 30 wrong tries in 15 min on one instance lock every login there for the rest of the window. Test "global: 30 wrong tries ...": before the fix `401 !== 429`, after: pass. Memory and counters are still lost on a cold start and not shared between instances (`api/brain-login.js` header comment). A durable limit needs a store or a firewall rule: D2 |
| Live limit | safe | | Live (21 Dec 2026 12:46 UTC): wrong tries 1-8 answered `401` in 1223-1357 ms, try 9 answered `429` in 373 ms (`out/tmp/live.json`) |
| Spoofed client address | safe | | After the limit, spoofed `X-Forwarded-For` + `X-Real-IP` and spoofed `X-Vercel-Forwarded-For` still got `429`: Vercel overwrites these headers (`out/tmp/live2.json`) |
| Concurrency on one instance | safe | | The limit check, scrypt (synchronous) and the record run with no `await` between them, so parallel requests are counted one by one (tests start up to 30 at once) |
| Fail-open to an old password | **fixed** | medium | `api/_brain.js` `passHash()` set the cache to `""` before opening pass.bin. When pass.bin was present but would not open (for example sealed with another key), the first call threw and **every later call accepted the older hash in BRAIN_SECRET**, so a password Fuad had changed quietly worked again. Now the brain stays locked on every call. `tests/security/pass-fail-closed.test.mjs` before: `[ 'refused', true, true ]` and login `200 !== 503`; after: pass |
| Timing-safe compare | safe | | `timingSafeEqual` on the scrypt output and on the session MAC (`api/_brain.js` `checkPassword`, `signedIn`). Length and type checks reject before scrypt, but they depend only on public rules |
| Error messages | safe | | Live bodies: `{"ok":false}` for 401/403/405, `{"ok":false,"wait":true}` for 429. No detail leaks |
| Replay | safe by design, low residual | low | The cookie is a bearer token until it expires. The password is sent only in a TLS POST; replaying the POST needs the password. Changing the password ends every session (the session key is derived from the hash) |
| Session token | safe | | `exp.HMAC-SHA256(HKDF(key, "session") keyed by the pass hash, exp)`: 256-bit MAC; forged, tampered, moved-expiry, foreign-key and expired cookies are refused (`session.test.mjs`); live forged cookie: `401` |
| Expiry | safe | | 7 days, signed into the token, checked on the server (`signedIn`) |
| Cookie flags | **fixed** | low | Was `fb_session` with `Path=/`: sent with every request on the host, including `/al_fuad_resume.pdf`, which `vercel.json` proxies to another deployment (Vercel's docs do not say whether cookies are forwarded; a reverse proxy normally forwards them). Now `fb_brain; Path=/api/brain; HttpOnly; Secure; SameSite=Strict; Max-Age=604800`, host-only. Login and lock also clear the old `fb_session`, which is no longer read. Before: `session.test.mjs` 4 failures; after: pass. Real browser: cookie sent only to `/api/brain` (`out/tmp/e2e.mjs`, 11 of 11) |
| Logout | safe | | Live `DELETE /api/brain-login` returned 200 with `Max-Age=0`; now clears both cookie names (test + e2e "lock clears the cookie"). Server-side revocation of a stolen cookie: backlog |
| CSRF, Origin | safe | | Live: cross-site Origin `403`, `Origin: null` `403`, no Origin with `Sec-Fetch-Site: cross-site` `403`, cross-site text/plain POST `403`, same origin `200` (`live2.json`). The data endpoint is GET-only, behind a SameSite=Strict cookie |
| CORS | safe | | `/api/brain` sends no `Access-Control-Allow-Origin` (live headers). Static files get `ACAO: *` from Vercel, but the viewer shell holds no data |
| Methods | safe | | Live: login `GET`/`PUT` `405`, brain `POST`/`OPTIONS` `405` with `Allow` |

### 3. Serving

| What | Verdict | Severity | Evidence (live, no session) |
|---|---|---|---|
| `/api/brain` (`?i=1`, `?p=NOW.md`, `?q=plan`, `?p=__proto__`) | safe | | all `401 {"ok":false}`, `no-store`, `noindex`, `nosniff`, `no-referrer` |
| `brain/brain.bin`, `brain/pass.bin`, `/brain.bin`, `/pass.bin` | safe | | `404` (the files are on GitHub anyway; see check 1) |
| `/api/_brain`, `/api/_brain.js` | safe | | `404` (not routes) |
| Source, maps, config | safe | | `/src/*.ts`, `/tools/*.mjs`, `/package.json`, `/vercel.json`, `/.git/*`, `/.env`, `/.vercel/project.json`, `/README.md`, `/dist/brain.html`: all `404`; every `assets/*.map`: `404`; no `.map` in `dist/` |
| `/_src` | safe | | a redirect (`Location: https://vercel.com/deployments/www.fuad24k.com/source`, Vercel login) |
| Asset bundles | safe | | `brain-DBvthNiQ.js`, `main-DyO63w_F.js`, polyfill: no scrypt hash, key, cookie name or password |
| Headers on `/brain`, `/brain.html` | safe | | CSP (`script-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'none'`), `X-Frame-Options: DENY`, `no-store`, `noindex`, `no-referrer` |
| Headers on `/brain.html/` | **fixed** | low | Live: `200` with the viewer and **none** of these headers (`public, max-age=0`, no CSP, no XFO, CDN `HIT`). Cause: Vercel compiles header sources with path-to-regexp `strict: true`. Now one rule, `/brain(.*)`. Vercel's own router (`@vercel/routing-utils` `getTransformedRoutes`, `out/tmp/vercel-headers.mjs`) gives all five headers to `/brain`, `/brain/`, `/brain.html`, `/brain.html/` and none to `/`. `vercel-headers.test.mjs` before: failed on `/brain/`; after: pass. Impact was small: a cross-site frame gets no SameSite=Strict cookie |
| XSS in the viewer | safe | | `src/brain/md.ts` escapes all text first and allows only http(s), mailto and existing pages as links. `viewer-xss.test.mjs`: 22 payloads, no tag outside the allowed set, no handler, no script link. Real browser: a page holding `<script>`, `<img onerror>`, a `javascript:` link and a hostile front-matter value ran nothing |
| Clickjacking | safe for the brain | | DENY + `frame-ancestors 'none'` on every viewer path. Main site is frameable: backlog |
| Open redirect | safe | | Only fixed targets: `location.replace("/")`, `location.href = "/brain"`; the one external rewrite has a fixed destination |
| Same-origin XSS on the main site (it would reach the API with Fuad's cookie) | safe | | No third-party scripts; every `innerHTML` in `src/main.ts` renders constants from `src/content.ts`; no URL, hash or storage input. The cookie path fix also keeps the token off main-site requests |

### 4. Supply chain and secrets

| What | Verdict | Severity | Evidence |
|---|---|---|---|
| `npm audit` | open, not shipped | low | 4 moderate: `glob <=14.0.5` (GHSA-3g3m-2fjr-6pw4, GHSA-c6wh-w8c3-cv3g) and `minimatch 7.0.0-11.0.7` (GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4), via `@donmccurdy/caporal` under the dev-only `@gltf-transform/cli`. Not in `dist/`, not in the functions. Fix is a breaking downgrade: backlog |
| Install scripts at build | safe | | Only `fsevents` (macOS only, skipped on Vercel's Linux) has an install script in `package-lock.json` |
| `dist/` | safe | | No `.map`, `.bin`, `.ts`, `.json`, `.env`; grep for scrypt, BRAIN_SECRET, passHash, fb_session, 32-byte base64 keys: none. Only email: the public `fuad@tigotek.net` |
| Repo and history | safe | | See check 1 (both public and local history). Personal data: the public contact email and the portfolio photo, both meant to be public. No phone numbers |
| `.gitignore` | safe | low | Ignores `node_modules/`, `dist/`, `.vercel/`, raw models. `keys.json` is kept outside the repo by design; guard entries: backlog |

### 5. The 4-tap gate: **safe**

`src/gate.ts` holds no secret: tap counting, a password box, and a POST to `/api/brain-login`. The hidden
`username` field `fuad24k-brain` only helps password managers. The built `main-DyO63w_F.js` has no key, hash or
password. The gate hides the door; the server is the lock.

## Live probing used

Playwright 1.66.1 (installed into `out/tmp/` from npm; integrity `sha512-dc9JMi1mUPTn0lNKkxLZQBFbFV3pU2xJjjCKx6mNi20ipII36WjWGsf+Yh/J7HrL5dxl4QtR3G892K/FLabMPw==`,
playwright-core `sha512-lP5efAl+gYWinAxY57w9Nmrx84KG5xTxwNkMp+wygEFVXHLLjSIoVqRqW0DgJlLcTdr4qOKjyiyMb3tLHxJBAg==`,
checked by npm), driving the cached Chromium headless shell 1255. Also `@vercel/routing-utils` (npm, into `out/tmp/`)
to evaluate `vercel.json`. 16 login POSTs in total: 8 reached the password check (random 24-character strings, never a
guess at the real password), 6 were stopped by the rate limit, 2 by the Origin check. If Fuad shared this Mac's public
address, logins from it waited for at most 15 minutes on that instance.

## changed

- `api/_brain.js`: fail-closed `passHash()`; cookie `fb_brain` on `Path=/api/brain`, legacy `fb_session` cleared;
  `sessionCookie()`/`clearCookie()` return Set-Cookie arrays; `bucket()` (IPv4, IPv6 /64, IPv4-mapped).
- `api/brain-login.js`: per-bucket limit (8 per 15 min), instance-wide ceiling (30 per 15 min), pruning.
- `vercel.json`: the two exact header rules became one `/brain(.*)` rule (same five headers).
- `tests/security/`: `helpers.mjs`, `pass-fail-closed`, `rate-limit`, `session`, `vercel-headers`, `viewer-xss`
  (21 tests), fixture `fixtures/unopenable-pass/brain/pass.bin` (random bytes in the pass.bin format; no key opens it).
- After deploy, Fuad logs in once more: the old `fb_session` cookie is no longer read.

## Checks run (real numbers)

- `node --test "tests/security/*.test.mjs"` on the fixes: **tests 21, pass 21, fail 0**.
- Same tests on the original code (fixes stashed): **pass 10, fail 11**. Each failure matched its fix; the 10 that
  pass are regression and evidence tests (one-address limit, right password, Origin, methods, main-site headers,
  function bundling, 4 XSS tests).
- `npm run build`: passes (tsc and vite; only the existing chunk-size and `__dirname` warnings).
- `node out/tmp/e2e.mjs` (real Chromium against the real handlers serving `dist/`, made-up key and bundle):
  **11 of 11 checks passed** (first run 9 of 11: two faults in the check script itself, fixed and rerun).
- `node out/tmp/vercel-headers.mjs vercel.json`: all five headers on `/brain`, `/brain/`, `/brain.html`,
  `/brain.html/`, `/brain/index.html`; none on `/`, `/index.html`, `/api/brain`, `/credits.html`.
- `npm audit`: 4 moderate, 0 high, 0 critical.

## decision_needed

**D1. The password is 5 letters and digits (high).**
- Issue: 62^5 = 916M possibilities (29.8 bits). Offline it is irrelevant (it does not unlock the file). Online it is
  the only barrier, and the limit is per instance, so a patient attacker with many instances in reach could get
  through in days to months.
- Options: (a) keep it; (b) a new password of 12+ random characters or 5 random words, set on the PC with
  `node tools/brain-pass.mjs <keys.json> < password-file`, then commit `brain/pass.bin` and deploy (the key and Vercel
  stay as they are); (c) add a second factor (TOTP), which is new code and a new device step.
- Recommendation: (b) now. 5 random words from a 7,776-word list is ~64 bits: at 1000 guesses a second that is about
  440 million years on average.
- Consequence: every open session ends; Fuad types a longer password once per 7 days.

**D2. A rate limit that survives cold starts and spans instances (medium; low once D1 is done).**
- Issue: counters live in each instance's memory (`api/brain-login.js`).
- Options: (a) a Vercel Firewall rate-limit rule on `POST /api/brain-login` (dashboard only, no code; check what the
  plan allows); (b) a shared store (Upstash Redis or similar) plus code to count there, which means a new integration
  and a new secret; (c) rely on D1.
- Recommendation: D1 first, then (a) as cheap defence in depth. Skip (b) unless more people get access.
- Consequence: (a) only Vercel settings change; (b) a new account and more moving parts.

**D3. The sealed bundle is in a public repo (low).**
- Issue: `brain/brain.bin` and `brain/pass.bin` are public, and the 15 Dec bundle has already been published. That is
  safe only while the key stays secret. If the key ever leaks, every bundle ever published opens.
- Options: (a) keep publishing from the public repo; (b) deploy from a private repo (or keep the bundle out of git)
  from now on; (c) rewrite public history.
- Recommendation: (b) at a convenient time. Never (c): the ciphertext is already out (clones, caches), and without the
  key it is noise anyway. Keep the key only in Vercel and the PC vault; if it ever might have leaked, rotate it with
  `tools/brain-keys.mjs` and re-bundle.
- Consequence: (b) means a Vercel Git setting change and moving the repo; no code change.

## backlog

- Server-side session revocation ("log out everywhere" without changing the password) needs state; today changing
  the password does it.
- Main site has no `frame-ancestors` / CSP (it is frameable; low, and the brain itself is not). Belongs with the site
  task.
- `npm audit`: move `@gltf-transform/cli` out of the deploy install or update it when a fixed release ships.
- `installCommand: "npm ci"` instead of `npm install` (exact lockfile installs; BRAIN_SECRET is readable by build-time
  code).
- `.gitignore`: guard lines for `keys.json`, `.env*` and `out/tmp/`. `out/tmp/` is not ignored in this clone (the
  brief assumed it was), so I added files by explicit path.
- A `test` script in `package.json` for `node --test "tests/security/*.test.mjs"` (package.json is not mine).
- The 700 ms pause after a wrong try costs function time but does not slow a parallel attacker; the limits do that.
- After deploy, PC: fetch `/brain.html/` and check the CSP header; log in once and check the cookie is `fb_brain` on
  `/api/brain`.

## blocked

Nothing.
