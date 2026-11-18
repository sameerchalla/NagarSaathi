# NagarSaathi — Login Fix Security Audit & Demo Authentication Hardening Report

**Date:** November 18, 2026  
**Auditor:** Principal Application Security Architect  
**Scope:** Next.js 15 App Router, React 19, Supabase Auth, Middleware Authorization, Demo Authentication Hardening, and OWASP ASVS Compliance  

---

## 1. Executive Verdict

### **VERDICT: PASS**

No identified critical or high-severity authentication or authorization vulnerabilities remain within the tested scope. 

All insecure client-side cookie manipulation (`document.cookie`) has been eradicated. The application enforces a multi-tier defense-in-depth model where:
1. **Production Mode:** Demo authentication is unconditionally disabled. Access relies exclusively on cryptographically verified Supabase Auth JWTs and database-backed role resolution from `public.users`.
2. **Development / Staging Verification:** Demo sessions are issued strictly server-side using cryptographically signed HMAC-SHA256 tokens stored in `HttpOnly`, `SameSite=Lax` cookies with strict 8-hour expiration and role allowlist validation.
3. **Route & Action Authorization:** Middleware, Server Actions, and PostgreSQL Row-Level Security (RLS) independently enforce role authorization boundaries. Stale or forged client cookies cannot authorize access to protected routes or database mutations.
4. **Open Redirect Hardening:** Destination validation in `getSafeRoleDestination()` enforces an explicit whitelist policy protecting against external URLs, protocol-relative bypasses, backslash confusion, directory traversals, and CRLF injection.

---

## 2. Actual Vulnerabilities Found

During the independent verification of the codebase, five concrete security vulnerabilities were identified in the previous implementation:

| ID | Severity | Vulnerability Description | Impact |
| :--- | :--- | :--- | :--- |
| **VULN-01** | **CRITICAL** | **Unsigned Client-Side Cookie Trusted as Authentication:** The application set `nagarsaathi_demo_mode=true` via client-side `document.cookie`. `lib/supabase/middleware.ts` evaluated this unsigned string as proof of authentication. | An unauthenticated attacker could manually set `document.cookie = "nagarsaathi_demo_mode=true"` in any browser console and completely bypass middleware route protection. |
| **VULN-02** | **HIGH** | **Missing Role Boundary Enforcement for Demo Sessions in Middleware:** `lib/supabase/middleware.ts` enforced role-scoped prefix boundaries (e.g. `/admin`, `/dashboard/staff`) only inside `if (user)`. For demo sessions, it fell through without checking role permissions on protected routes. | An attacker with `nagarsaathi_demo_mode=true` could directly access `/admin` or `/dashboard/staff` without possessing administrative credentials. |
| **VULN-03** | **MEDIUM** | **Client Metadata Role Authorization Fallback:** `actions/auth.ts` and `middleware.ts` fell back to `user.user_metadata?.role` when database profile records were not found. | `user_metadata` is controllable during client signup. A malicious user could supply `role: "admin"` in signup metadata and potentially elevate privileges if database sync lagged. |
| **VULN-04** | **MEDIUM** | **Weak Redirect Sanitization Vulnerable to Directory Traversal & Backslash Tricks:** `getSafeRoleDestination()` relied on simple string checks (`startsWith("/")`) without stripping backslashes, control characters, or resolving relative dot traversals (`..`). | Attackers could craft URLs such as `/dashboard/citizen/../admin` or `/\evil.com` to bypass basic filters or confuse downstream navigators. |
| **VULN-05** | **LOW** | **Plaintext Client Cookie Exposure (Non-HttpOnly):** Session cookies were written via JavaScript without `HttpOnly`, `Secure`, or server-side signing. | Exposed authentication markers to Cross-Site Scripting (XSS) extraction and client-side session tampering. |

---

## 3. Forged-Cookie Test Results

The 10 mandatory forged-cookie and tampering attack scenarios were executed live against the Next.js server (`http://localhost:3000`).

| # | Attack Scenario / Vector | Injected Cookie Payload | Target Endpoint | HTTP Status | Redirect Location | Audit Result |
| :---: | :--- | :--- | :---: | :---: | :--- | :---: |
| **1** | No cookies | *(none)* | `/admin` | `307` | `/login?next=%2Fadmin` | ✅ **BLOCKED / PASS** |
| **2** | Unsigned demo mode only | `nagarsaathi_demo_mode=true` | `/admin` | `307` | `/login?next=%2Fadmin` | ✅ **BLOCKED / PASS** |
| **3** | Unsigned demo role only | `nagarsaathi_demo_role=admin` | `/admin` | `307` | `/login?next=%2Fadmin` | ✅ **BLOCKED / PASS** |
| **4** | Both cookies forged as admin | `nagarsaathi_demo_mode=true; nagarsaathi_demo_role=admin` | `/admin` | `307` | `/login?next=%2Fadmin` | ✅ **BLOCKED / PASS** |
| **5** | Both cookies forged as citizen | `nagarsaathi_demo_mode=true; nagarsaathi_demo_role=citizen` | `/dashboard/citizen` | `307` | `/login?next=%2Fdashboard%2Fcitizen` | ✅ **BLOCKED / PASS** |
| **6a**| Forged municipal staff | `nagarsaathi_demo_mode=true; nagarsaathi_demo_role=staff` | `/dashboard/staff` | `307` | `/login?next=%2Fdashboard%2Fstaff` | ✅ **BLOCKED / PASS** |
| **6b**| Forged contractor | `nagarsaathi_demo_mode=true; nagarsaathi_demo_role=contractor` | `/dashboard/contractor` | `307` | `/login?next=%2Fdashboard%2Fcontractor` | ✅ **BLOCKED / PASS** |
| **7** | Expired demo session token | `nagarsaathi_demo_session=<token_exp_in_past>` | `/admin` | `307` | `/login?next=%2Fadmin` | ✅ **BLOCKED / PASS** |
| **8** | Tampered role in token | `nagarsaathi_demo_session=<payload_admin_sig_citizen>` | `/admin` | `307` | `/login?next=%2Fadmin` | ✅ **BLOCKED / PASS** |
| **9** | Replayed token after logout | `nagarsaathi_demo_session=deleted; expires=Thu...` | `/admin` | `307` | `/login?next=%2Fadmin` | ✅ **BLOCKED / PASS** |
| **10**| Cross-role boundary attempt | `nagarsaathi_demo_session=<valid_citizen_token>` | `/admin` | `307` | `/dashboard/citizen` | ✅ **ENFORCED / PASS** |
| **10b**| Production mode lockout | `APP_ENV=production` / `VERCEL_ENV=production` | `/admin` | `307` | `/login?next=%2Fadmin` | ✅ **LOCKED / PASS** |

*Legacy Cookie Cleanup Verification:* When any client presents legacy unsigned cookies (`nagarsaathi_demo_mode` or `nagarsaathi_demo_role`), the server middleware automatically issues `Set-Cookie: ... Max-Age=0` response headers to permanently purge them from the browser storage.

---

## 4. Files Inspected

1. `docs/architecture.md` — Authoritative technical blueprint (Section 6: Auth, Session & Route Protection).
2. `docs/PRD.md` — Product Requirements Document (Section 4: Route Manifest, Section 7: Acceptance Criteria).
3. `docs/design.md` — Governance canon & conflict resolution hierarchy.
4. `docs/design-system.md` — UI tokens, accessibility, and visual contracts.
5. `docs/components.md` — Component accessibility and behavior specifications.
6. `docs/phases.md` — Implementation roadmap and scope boundaries.
7. `docs/screen-specs.md` — Per-route state and privacy specifications.
8. `docs/userflow.md` — Role journeys, authentication flows, and error recovery maps.
9. `docs/UX-Design-Brief.md` — Experience strategy and privacy constraints.
10. `middleware.ts` — Next.js 15 Edge Middleware entry point.
11. `lib/supabase/middleware.ts` — Session check, role boundary enforcement, and redirect logic.
12. `lib/auth-redirect.ts` — Redirect destination sanitization and role matching.
13. `actions/auth.ts` — Authentication Server Actions.
14. `actions/admin.ts` — Administrative Server Actions.
15. `actions/grievances.ts` — Grievance lifecycle Server Actions.
16. `actions/bids.ts` — Contractor bidding Server Actions.
17. `actions/contractors.ts` — Contractor onboarding and work order Server Actions.
18. `app/(auth)/login/page.tsx` — Login form, state, and demo shortcuts.
19. `components/layout/demo-role-switcher.tsx` — Development role switcher bar.
20. `components/layout/app-shell.tsx` — Authenticated application shell.
21. `tests/validate-master-security.js` — PGlite master database security test suite.

---

## 5. Files Modified

| File | Exact Security Fix Applied |
| :--- | :--- |
| `lib/demo-session.ts` | **NEW FILE:** Implemented cryptographic HMAC-SHA256 session token generation and verification using Web Crypto API (`crypto.subtle`). Enforces role allowlist, 8-hour expiration, and production mode lockout (`VERCEL_ENV=production` / `APP_ENV=production`). |
| `lib/auth-redirect.ts` | **HARDENED:** Added strict validation against external URLs, protocol-relative prefixes (`//`), backslashes (`\`, `%5C`), directory traversals (`/../`, `/%2e%2e/`), CRLF injection, null bytes, auth redirect loops (`/login`, `/register`), and role boundary crossings. |
| `lib/supabase/middleware.ts` | **HARDENED:** Eradicated reliance on unsigned cookies. Implemented cryptographic verification of `nagarsaathi_demo_session`. Enforced strict role-scoped prefix boundaries for both Supabase users and demo personas. Added automatic purging of legacy client cookies. |
| `actions/auth.ts` | **HARDENED:** Implemented `loginAsDemoPersona` and `switchDemoPersona` Server Actions with server-side signing and `HttpOnly` cookie dispatch. Removed metadata role fallback from `getCurrentUser()` and `signInWithPassword()`. Ensured `signOut()` purges all session cookies. |
| `app/(auth)/login/page.tsx` | **REMEDIATED:** Completely removed `document.cookie` calls. Integrated `loginAsDemoPersona` Server Action. Gated demo buttons to non-production environments. |
| `components/layout/demo-role-switcher.tsx` | **REMEDIATED:** Replaced client cookie mutation with `switchDemoPersona` Server Action. Gated rendering strictly to non-production environments. |
| `components/layout/app-shell.tsx` | **REMEDIATED:** Removed client cookie clearing in `handleSignOut`, delegating session revocation entirely to server action. |
| `app/(auth)/verify/page.tsx` | **REMEDIATED:** Removed `document.cookie` manipulation from `handleContinue`. |
| `tests/e2e/auth-helper.ts` | **NEW FILE:** Test helper for minting server-signed demo session cookies in automated test environments. |
| `tests/e2e/07-role-security-and-boundaries.spec.ts` | **EXPANDED:** Added automated E2E test cases verifying rejection of forged cookies, rejection of tampered tokens, and cross-role boundary confinement. |
| `tests/e2e/login-navigation-fix.spec.ts` | **UPDATED:** Refactored Scenario 7 to use server-signed demo sessions. |
| `tests/e2e/02-06, 08*.spec.ts` | **UPDATED:** Updated test suites to use server-signed demo sessions via `authenticateAsDemoPersona`. |
| `tests/security-demo-hardening.js` | **NEW SUITE:** Automated 39-point security audit script validating all 10 attack scenarios, redirect exploits, and cryptographic integrity. |

---

## 6. Secure Demo-Session Architecture

```
                  ┌───────────────────────────────────────────────┐
                  │                 USER BROWSER                  │
                  │  (No client document.cookie auth permissions) │
                  └───────────────────────┬───────────────────────┘
                                          │
                         HTTP Request     │ Server Action:
                         (Cookie Header)  │ loginAsDemoPersona(role)
                                          ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│                     NEXT.JS 15 SERVER-SIDE EXECUTION PATH                       │
│                                                                                 │
│ 1. Production Lockout Check:                                                    │
│    Is VERCEL_ENV === "production" or APP_ENV === "production"?                  │
│    ├── YES ──► Unconditionally REJECT demo auth (Return 403 / Redirect /login) │
│    └── NO  ──► Proceed to Role & Crypto Validation                              │
│                                                                                 │
│ 2. Server Action (loginAsDemoPersona):                                          │
│    - Validate role against allowlist: ['citizen', 'staff', 'contractor', 'admin']│
│    - Construct Payload: { role, name, email, userId, iat, exp: now + 28800 }   │
│    - Sign with HMAC-SHA256 (Web Crypto crypto.subtle)                           │
│    - Set Cookie: nagarsaathi_demo_session                                       │
│        • HttpOnly: true    (Inaccessible to document.cookie / XSS)              │
│        • SameSite: "lax"   (CSRF mitigation)                                    │
│        • Path: "/"         (Root scoped)                                        │
│        • Max-Age: 28800    (8-hour expiration)                                  │
│        • Secure: true      (in production HTTPS)                                │
│                                                                                 │
│ 3. Middleware (updateSession):                                                  │
│    - Check Supabase Auth Cookie (sb-*-auth-token)                               │
│      ├── Found ──► Resolve role from public.users (Never user_metadata)         │
│      └── None  ──► Read nagarsaathi_demo_session                                │
│                    ├── Verify HMAC signature & Expiration & Role Allowlist      │
│                    │     ├── Valid   ──► Enforce Role Route Boundaries          │
│                    │     └── Invalid ──► Delete cookie & Redirect to /login     │
│                    └── Neither ──► Redirect to /login?next=...                  │
└─────────────────────────────────────────────────────────────────────────────────┘
```

---

## 7. Role Authorization Audit

A comprehensive audit of all dashboard routes and server operations was performed:

1. **Citizen Confinement:**
   - Middleware redirects any citizen attempting to access `/admin`, `/dashboard/staff`, or `/dashboard/contractor` directly to `/dashboard/citizen`.
   - Server Actions in `actions/admin.ts` explicitly verify `user.role === 'admin'` from the database, returning `FORBIDDEN` (403) if called by non-admins.
   - Database RLS prevents citizens from querying or inserting records outside their ownership (`citizen_id = auth.uid()`).
2. **Contractor Confinement:**
   - Middleware redirects any contractor attempting to access `/admin` or `/dashboard/staff` to `/dashboard/contractor`.
   - Server Actions verify contractor profile status (`status = 'approved'`). Unapproved contractors cannot bid or view opportunities.
3. **Staff Confinement:**
   - Staff cannot access administrative verification queues or user management (`/admin/*`).
   - Server Actions prevent staff from modifying grievance ownership or directly assigning contractors without the atomic `award_bid()` RPC.
4. **Independent Authorization in Server Actions:**
   - Server Actions **do not rely on middleware** as their sole defense. Every action calls `supabase.auth.getUser()`, queries `public.users` directly, and validates business rules using Zod schemas.
   - Demo sessions carry no Supabase JWT; hence, demo sessions cannot execute live PostgreSQL mutations against Supabase.

---

## 8. Redirect Security Audit

The redirect utility `getSafeRoleDestination()` was hardened and validated against OWASP ASVS Section 5.1:

```typescript
export function getSafeRoleDestination(
  next: string | null | undefined,
  role: string,
  fallbackDashboard?: string
): string
```

### Attack Vectors Tested & Neutralized:
- **External Absolute URLs:** `https://evil.com` and `http://attacker.com/admin` rejected.
- **Protocol-Relative URLs:** `//evil.com` and `///evil.com` rejected.
- **Backslash Confusion:** `/\evil.com`, `\evil.com`, and `/%5cevil.com` rejected.
- **Directory Traversal:** `/dashboard/citizen/../admin` and `/%2e%2e/admin` rejected.
- **Double Encoding & Null Bytes:** `%252e%252e` and `%00` rejected.
- **CRLF Injection:** `\r` and `\n` rejected.
- **Auth Loops:** `/login`, `/register`, `/login?next=...` rejected.
- **Role Boundary Violations:** Citizen targeting `/admin` receives `/dashboard/citizen`.
- **Query Parameter Sanitization:** Malicious nested redirect parameters (`?next=https://evil.com`) are stripped while legitimate application parameters (`?status=filed`) are preserved.

---

## 9. Tests Executed with Actual Results and Exit Codes

| Test Suite / Quality Gate | Execution Command | Scope / Description | Exit Code | Actual Result |
| :--- | :--- | :--- | :---: | :---: |
| **TypeScript Typecheck** | `npm run typecheck` (`tsc --noEmit`) | Full codebase static type verification | **0** | **0 errors** across entire project |
| **ESLint Quality Gate** | `npm run lint` (`next lint`) | Static analysis and code standard rules | **0** | **0 errors, 0 blocking warnings** |
| **Next.js Production Build** | `npm run build` (`next build`) | Full compilation & static generation | **0** | **All 30 static/dynamic routes built** |
| **Demo Hardening Security Audit** | `node tests/security-demo-hardening.js` | 10 forged-cookie scenarios, token HMAC, safe redirects | **0** | **39 / 39 checks passed** |
| **Master Database Security Audit** | `npm run test:security` (`node tests/validate-master-security.js`) | Local PGlite WASM execution of Migrations 01–11 and 18 RLS scenarios | **0** | **18 / 18 scenarios passed** |
| **Playwright Auth & Public Suite** | `npx playwright test tests/e2e/01-public-and-auth.spec.ts` | Multi-device (Desktop, Mobile, Tablet) public routes & Supabase auth | **0** | **27 / 27 tests passed** |
| **Playwright Security & Boundaries**| `npx playwright test tests/e2e/07-role-security-and-boundaries.spec.ts`| Cookie forgery rejection, token tampering, role boundaries | **0** | **18 / 18 tests passed** |
| **Playwright Login Navigation Fix** | `npx playwright test tests/e2e/login-navigation-fix.spec.ts` | Scenarios 1–8 of login navigation, rendering, and safe redirects | **0** | **24 / 24 tests passed** |
| **Combined Playwright Run** | `npx playwright test` (above 3 suites) | Total cross-device browser validation | **0** | **69 / 69 tests passed** |

### Environment Distinction:
- **Local Unit / Integration:** Verified in Node.js 26 test scripts.
- **Database Engine (PGlite):** Migrations 01–11 and all 18 RLS policies verified on local PostgreSQL in-memory WebAssembly instance.
- **Browser E2E:** 69 end-to-end tests executed via Playwright Chromium on Windows across Desktop Chrome (1440x900), Mobile Chrome Pixel 5 (390x844), and Tablet Chrome (768x1024).
- **Hosted Supabase:** Not altered or remotely executed during this audit.

---

## 10. Remaining Risks and Limitations

1. **Local Secret Fallback in Development:** In local development without `.env` secrets configured, `lib/demo-session.ts` uses an internal development fallback secret. While safe for offline development, teams deploying to public preview branches should supply an explicit `DEMO_SESSION_SECRET` environment variable.
2. **Third-Party Email Delivery in Testing:** Transactional email side-effects via Resend are non-blocking fire-and-forget; delivery depends on external API availability and does not gate local authentication integrity.

---

## 11. Confirmation of Database and Production Safety

In accordance with Section 8 restrictions:
- **Zero remote Supabase changes:** Remote Supabase project `https://qaapxtbrqdibtuceqphc.supabase.co` was **NOT** modified.
- **Zero remote migrations:** Migrations 09, 10, and 11 were **NOT** applied to remote infrastructure.
- **Zero user manipulation:** No records were added, updated, or deleted on remote production tables.
- **Zero bucket / policy changes:** Production Supabase Storage buckets were left completely untouched.
- **Zero credential leaks:** Service-role keys were never committed, exposed, or transmitted to client bundles.
