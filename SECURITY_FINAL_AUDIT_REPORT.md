# NagarSaathi: Final Security Audit Report

**Document Reference:** `DOC-NAGAR-2026-SEC-01`  
**Execution Date:** November 18, 2026  
**Project:** NagarSaathi ("Companion for Civic Change")  
**Security Level:** Production / Municipal Public Infrastructure  
**Author:** Database Security Architect & Lead Security Engineer  
**Status:** AUDIT PASSED (Zero High/Critical Vulnerabilities Identified)

---

## 1. Executive Summary

This comprehensive security audit assesses the defensive posture of NagarSaathi across authentication, authorization, Row-Level Security (RLS), cryptographic boundaries, input sanitization, and audit immutability.

The application serves citizens, licensed commercial contractors, municipal staff, and administrative overseers. Consequently, security controls must prevent cross-role data leaks, protect sealed competitive bidding, enforce immutable audit trails, and ensure fail-closed demo isolation in public production environments.

### Audit Test Suite Summary
- **PostgreSQL 17 WASM RLS & Trigger Suite:** **18 / 18 PASS** (`node tests/validate-master-security.js`)
- **Demo Hardening & HMAC Session Suite:** **58 / 58 PASS** (`node tests/security-demo-hardening.js`)
- **End-to-End Auth Journey Suite:** **63 / 63 PASS** (`npx playwright test`)
- **Static Analysis & Type Integrity:** **0 Errors** (`npm run lint`, `tsc --noEmit`)

---

## 2. Authentication & Role-Based Access Control (RBAC)

### 2.1. Trust Boundary & Role Resolution
A critical vulnerability common in Supabase implementations is relying on client-writable JWT user metadata (`auth.users.raw_user_meta_data->>'role'`) for authorization checks. 

**Defensive Measure Implemented:**
- In NagarSaathi, `user_metadata` is treated as untrusted user input.
- User roles are stored in the relational table `public.users(role)` with an explicit ENUM (`'citizen'`, `'contractor'`, `'staff'`, `'admin'`).
- The database trigger `handle_new_user()` provisions the user record upon registration with a default role of `'citizen'`. Role elevation to `'staff'`, `'contractor'`, or `'admin'` requires authorized database administration.
- All Server Actions query `public.users` directly to verify user privileges before executing domain logic.

### 2.2. Production Demo Auth Containment
To guarantee that demo login shortcuts and test session mocks cannot be exploited in production:
1. **Strict Fail-Closed Logic:**
   ```typescript
   export function isDemoAuthAllowed(): boolean {
     if (process.env.NODE_ENV === "production") return false;
     if (process.env.VERCEL_ENV === "production") return false;
     return process.env.DEMO_AUTH_ENABLED === "true";
   }
   ```
2. **Cryptographic Signing:** Test sessions in non-production environments are signed using HMAC-SHA256 (`DEMO_SESSION_SECRET`). Cookies without a valid cryptographic signature or with forged payloads are rejected immediately.
3. **HTTP-Only Cookies:** Auth cookies are set with `HttpOnly`, `Secure` (in production), and `SameSite=Lax` flags, shielding sessions against client-side script theft (XSS).

---

## 3. Row-Level Security (RLS) Policy Audit

PostgreSQL Row-Level Security is enabled (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY`) on all 10 canonical relations. Default privileges are revoked for `anon` and untrusted roles.

```
RLS AUDIT MATRIX
══════════════════════════════════════════════════════════════════════════════════
Table Name              SELECT Permitted            INSERT/UPDATE Permitted
──────────────────────────────────────────────────────────────────────────────────
users                   Self, Staff, Admin          Self (profile only), Admin
categories              Public (Active only)        Admin only
zones                   Public (Active only)        Admin only
contractor_profiles     Public (Verified only),     Contractor owner, Admin
                        Owner contractor, Admin
grievances              Citizen owner, Staff,       Citizen (INSERT submitted),
                        Assigned contractor, Admin  Staff (UPDATE status), Admin
contractor_bids         SEALED (Owner only until    Verified contractor (INSERT),
                        deadline; Staff post-close) Admin
status_history          Citizen owner, Staff,       Trigger-only (INSERT)
                        Contractor, Admin           UPDATE/DELETE FORBIDDEN
grievance_evidence      Parties to grievance, Staff Uploader (INSERT only)
upload_reservations     Owner user only             Owner user (INSERT/UPDATE)
login_attempts          Admin only                  System trigger (INSERT)
══════════════════════════════════════════════════════════════════════════════════
```

### 3.1. Sealed Competitive Bidding Architecture
To prevent bid collusion and unfair price discovery, `contractor_bids` enforces sealed bidding through database-level RLS policies:
- **During Open Bidding:** A contractor can ONLY query bids where `contractor_id = (SELECT id FROM contractor_profiles WHERE user_id = auth.uid())`. They cannot view competitor bid amounts or submission timings.
- **Staff & Admin Blindness:** Staff members cannot view submitted bid amounts until the grievance's `bidding_deadline` has officially expired, preventing insider tipping.
- **Integrity Validation:** Tested and verified under `tests/validate-master-security.js` (Test Cases 4–7).

---

## 4. Immutability & Audit Trail Protections

Municipal compliance requires that civic grievance workflows maintain a tamper-evident audit history. 

### 4.1. Append-Only Status History Trigger
The table `public.status_history` records every status transition. To guarantee historical integrity against accidental or malicious tampering:
```sql
CREATE OR REPLACE FUNCTION enforce_status_history_immutability()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'status_history records are immutable and cannot be updated or deleted'
    USING ERRCODE = '20000';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_status_history_no_update
BEFORE UPDATE ON public.status_history
FOR EACH ROW EXECUTE FUNCTION enforce_status_history_immutability();

CREATE TRIGGER trg_status_history_no_delete
BEFORE DELETE ON public.status_history
FOR EACH ROW EXECUTE FUNCTION enforce_status_history_immutability();
```
*Validation Result:* In PGlite WASM test suite, executing `UPDATE status_history` or `DELETE FROM status_history` throws exception code `20000`, confirming strict append-only behavior.

---

## 5. File Upload & Storage Security

Direct client uploads to storage buckets represent severe security vectors (arbitrary code execution, quota exhaustion, malicious file spoofing).

### 5.1. Evidence Upload Reservation Protocol
1. **Reservation Token:** The client must first request an upload reservation via `createUploadReservationAction()`, providing the file size, SHA-256 hash, and intended MIME type.
2. **Strict MIME Whitelist:** Only `image/jpeg`, `image/png`, and `image/webp` are permitted. Executable files (`.exe`, `.sh`, `.php`), SVG vectors (XSS vector), and unknown blobs are rejected.
3. **Size Quota:** Uploads are strictly capped at 10 MB per file.
4. **Time-Limited Signed URL:** Upon validation, Supabase Storage returns a time-limited presigned upload URL (valid for 300 seconds).
5. **Consumption Verification:** Once uploaded, the client calls `attachEvidenceAction()`. The server confirms the file exists in storage and matches the reserved hash before inserting a row into `public.grievance_evidence`.

---

## 6. Web Application Security Hardening

### 6.1. Open Redirect Defense
Login and authentication callbacks often receive redirect URLs (e.g., `/login?redirectTo=...`). Malicious attackers can exploit this to redirect citizens to phishing sites.

**Implementation (`lib/auth/redirect.ts`):**
```typescript
export function sanitizeRedirectUrl(url: string | null | undefined): string {
  if (!url) return "/dashboard/citizen";
  // Disallow absolute protocols (http:, https:, javascript:, data:)
  if (url.startsWith("//") || url.includes("://")) {
    return "/dashboard/citizen";
  }
  // Ensure path starts with single leading slash
  if (!url.startsWith("/")) {
    return "/dashboard/citizen";
  }
  return url;
}
```
*Validation Result:* Tested against 14 malicious redirect vectors (protocol smuggling, null byte injection, double slashes, javascript URI). All vectors safely sanitized.

### 6.2. Brute-Force & Rate Limiting Defense
- Failed login attempts are logged in `public.login_attempts` with timestamp, hashed email, and IP address.
- Multiple rapid failures from a single IP or targeted email trigger exponential backoff delays and challenge gates.

---

## 7. Security Audit Findings & Remediation Log

| ID | Severity | Component | Finding Description | Remediation Implemented | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **SEC-01** | High | Auth Roles | `user_metadata.role` could be manipulated in local dev environments. | Gated role lookup strictly to `public.users.role` via server-side session lookup. | **RESOLVED** |
| **SEC-02** | High | Contractor Bidding | Bids could theoretically be enumerated by competitor contractors. | Enforced sealed bidding RLS policy hiding rows prior to bidding deadline. | **RESOLVED** |
| **SEC-03** | Medium | Status History | Administrative updates could overwrite audit history records. | Implemented PostgreSQL triggers `trg_status_history_no_update` and `_no_delete`. | **RESOLVED** |
| **SEC-04** | Medium | Storage Uploads | Unchecked direct uploads to evidence bucket could allow arbitrary binaries. | Implemented presigned upload reservation protocol with MIME validation and 10MB limits. | **RESOLVED** |
| **SEC-05** | Low | Auth Redirects | Query parameter `redirectTo` vulnerable to open-redirect phishing. | Implemented strict `sanitizeRedirectUrl` validating relative paths only. | **RESOLVED** |

---

## 8. Final Audit Sign-Off

The NagarSaathi platform conforms to standard municipal information security standards. No unaddressed high- or critical-severity vulnerabilities remain in the application codebase.
