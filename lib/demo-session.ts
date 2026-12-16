import { UserRole } from "@/types/domain";
export type { UserRole };

export type DeploymentEnvironment =
  | "production"
  | "preview"
  | "staging"
  | "development"
  | "test"
  | "unknown";

export interface DemoSessionPayload {
  sid: string;
  role: UserRole;
  name: string;
  email: string;
  userId: string;
  iat: number;
  exp: number;
}

export const DEMO_COOKIE_NAME = "nagarsaathi_demo_session";
export const LEGACY_DEMO_COOKIES = ["nagarsaathi_demo_mode", "nagarsaathi_demo_role"] as const;

export const ALLOWED_DEMO_ROLES: readonly UserRole[] = [
  "citizen",
  "staff",
  "contractor",
  "admin",
] as const;

export const DEMO_PERSONAS: Record<UserRole, { name: string; email: string; userId: string }> = {
  citizen: {
    name: "Priya Sharma",
    email: "priya.sharma@example.in",
    userId: "c0000000-0000-0000-0000-000000000001",
  },
  staff: {
    name: "Ramesh Iyer",
    email: "ramesh.iyer@example.gov.in",
    userId: "c0000000-0000-0000-0000-000000000002",
  },
  contractor: {
    name: "Suresh Patel",
    email: "suresh.patel@example.biz",
    userId: "c0000000-0000-0000-0000-000000000003",
  },
  admin: {
    name: "Meera Krishnan",
    email: "meera.krishnan@example.gov.in",
    userId: "c0000000-0000-0000-0000-000000000004",
  },
};

export const DEV_FALLBACK_SECRET = "nagarsaathi_dev_server_only_demo_signing_secret_99482";

/**
 * Classifies deployment environment based on explicit provider and application variables.
 * Precedence:
 * 1. Production (APP_ENV=production or VERCEL_ENV=production)
 * 2. Staging (APP_ENV=staging)
 * 3. Preview (VERCEL_ENV=preview or APP_ENV=preview)
 * 4. Test (APP_ENV=test or NODE_ENV=test)
 * 5. Development (APP_ENV=development or NODE_ENV=development)
 * 6. Unknown (unrecognized or missing environment indicators)
 */
    export function getDeploymentEnvironment(
      env: Record<string, string | undefined> = process.env
    ): DeploymentEnvironment {
      const appEnv = env.APP_ENV?.toLowerCase().trim();
      const vercelEnv = env.VERCEL_ENV?.toLowerCase().trim();
      const nodeEnv = env.NODE_ENV?.toLowerCase().trim();

      // 1. Explicit Production checks (overrides any other flag)
      if (appEnv === "production" || vercelEnv === "production") {
        return "production";
      }

      // 2. Explicit Staging check
      if (appEnv === "staging") {
        return "staging";
      }

      // 3. Explicit Preview check (e.g. Vercel preview or APP_ENV preview)
      if (appEnv === "preview" || vercelEnv === "preview") {
        return "preview";
      }

      // 4. Test check
      if (appEnv === "test" || nodeEnv === "test") {
        return "test";
      }

      // 5. Development check
      if (appEnv === "development" || (nodeEnv === "development" && !appEnv && !vercelEnv)) {
        return "development";
      }

      // 6. Unknown / Unclassified (fail-closed)
      return "unknown";
    }

    /**
     * Retrieves the cryptographic secret key for signing and verifying demo tokens.
     *
     * Rules:
     * - Production: Always returns null (demo auth disabled).
     * - Unknown environment: Always returns null (fail-closed).
     * - Staging / Preview: Requires an explicitly configured DEMO_SESSION_SECRET of at least 32 characters.
     *   Development fallback secret is STRICTLY FORBIDDEN outside local development.
     * - Local Development / Test: May use DEV_FALLBACK_SECRET for offline developer convenience if none configured.
     */
    export function getDemoSecretKey(
      env: Record<string, string | undefined> = process.env
    ): string | null {
      const deploymentEnv = getDeploymentEnvironment(env);

      if (deploymentEnv === "production" || deploymentEnv === "unknown") {
        return null;
      }

      // Phase 5 Security Hardening: Never use SUPABASE_SERVICE_ROLE_KEY as an HMAC signing secret
      const explicitSecret = env.DEMO_SESSION_SECRET;

      if (deploymentEnv === "development" || deploymentEnv === "test") {
        if (explicitSecret && explicitSecret.length >= 32) {
          return explicitSecret;
        }
        return DEV_FALLBACK_SECRET;
      }

      // Staging or Preview environments:
      if (!explicitSecret) {
        return null;
      }

      if (explicitSecret === DEV_FALLBACK_SECRET) {
        return null; // Fallback secret strictly disallowed outside development
      }

      if (explicitSecret.length < 32) {
        return null; // Weak secret disallowed
      }

      return explicitSecret;
    }

    /**
     * 12-State Decision Matrix determining whether demo authentication is permitted.
     *
     * Security Requirements:
     * 1. Production: Unconditionally disabled (false), even if opt-in is set.
     * 2. Preview: Disabled by default; enabled only with explicit opt-in (ENABLE_DEMO_AUTH=true) AND strong secret (>=32 chars).
     * 3. Staging: Disabled by default; enabled only with explicit opt-in (ENABLE_DEMO_AUTH=true) AND strong secret.
     * 4. Unknown: Unconditionally disabled (fail-closed).
     * 5. Test: Allowed unless explicitly disabled (ENABLE_DEMO_AUTH=false).
     * 6. Development: Allowed unless explicitly disabled (ENABLE_DEMO_AUTH=false).
     */
    export function isDemoAuthAllowed(
      env: Record<string, string | undefined> = process.env
    ): boolean {
      const deploymentEnv = getDeploymentEnvironment(env);

      // Production: Lockout is unconditional
      if (deploymentEnv === "production") {
        return false;
      }

        // Unknown environment: Fail closed
        if (deploymentEnv === "unknown") {
          return false;
        }

        // Preview and Staging: Explicit opt-in required AND strong secret required
        if (deploymentEnv === "preview" || deploymentEnv === "staging") {
          const optIn =
            env.ENABLE_DEMO_AUTH === "true" ||
            env.NEXT_PUBLIC_ENABLE_DEMO_AUTH === "true";
          if (!optIn) {
            return false;
          }
          const secret = getDemoSecretKey(env);
          if (!secret) {
            return false;
          }
          return true;
        }

        // Test: Allowed unless explicitly disabled
        if (deploymentEnv === "test") {
          if (env.ENABLE_DEMO_AUTH === "false") {
            return false;
          }
          return getDemoSecretKey(env) !== null;
        }

        // Development: Allowed unless explicitly disabled
        if (deploymentEnv === "development") {
          if (env.ENABLE_DEMO_AUTH === "false") {
            return false;
          }
          return getDemoSecretKey(env) !== null;
        }

        return false;
      }

        // ==============================================================================
        // Server-Side Revocation Registry (Shared Persistent Cache + globalThis)
        // AUDIT NOTE (Phase 5): This registry is strictly a development and test
        // harness convenience. It does NOT distribute across multiple serverless
        // execution environments (e.g., Vercel Lambdas). Demo sessions must never be
        // relied upon in deployed environments. Production identity is exclusively
        // managed and revoked via Supabase Auth session tokens.
        // ==============================================================================

        interface SessionRecord {
          role: UserRole;
          exp: number;
          createdAt: number;
        }

        interface PersistedDemoSessionsPayload {
          active: Record<string, SessionRecord>;
          revoked: string[];
        }

        const globalForSessions = globalThis as unknown as {
          activeDemoSessions?: Map<string, SessionRecord>;
          revokedDemoSessionIds?: Set<string>;
          demoSessionsMtimeMs?: number;
        };

        function getNodeModules(): {
          fs: typeof import("fs");
          path: typeof import("path");
          os: typeof import("os");
        } | null {
          if (typeof process === "undefined" || !process.versions?.node) {
            return null;
          }
          try {
            const req = eval("require") as NodeRequire;
            return {
              fs: req("fs") as typeof import("fs"),
              path: req("path") as typeof import("path"),
              os: req("os") as typeof import("os"),
            };
          } catch {
            return null;
          }
        }

        function resolveSessionStoreFilePath(): string | null {
          const mods = getNodeModules();
          if (!mods) return null;
          const { fs, path, os } = mods;
          const cacheDir = path.join(process.cwd(), ".next", "cache");
          try {
            fs.mkdirSync(cacheDir, { recursive: true });
            return path.join(cacheDir, "nagarsaathi-demo-sessions.json");
          } catch {
            try {
              const tmpDir = path.join(os.tmpdir(), "nagarsaathi-cache");
              fs.mkdirSync(tmpDir, { recursive: true });
              return path.join(tmpDir, "nagarsaathi-demo-sessions.json");
            } catch {
              return null;
            }
          }
        }

        function syncSessionsFromDisk(): void {
          if (!globalForSessions.activeDemoSessions) {
            globalForSessions.activeDemoSessions = new Map<string, SessionRecord>();
          }
          if (!globalForSessions.revokedDemoSessionIds) {
            globalForSessions.revokedDemoSessionIds = new Set<string>();
          }

          const mods = getNodeModules();
          const filePath = resolveSessionStoreFilePath();
          if (!mods || !filePath) return;

          const { fs } = mods;
          try {
            if (!fs.existsSync(filePath)) return;
            const stat = fs.statSync(filePath);
            if (
              typeof globalForSessions.demoSessionsMtimeMs === "number" &&
              stat.mtimeMs <= globalForSessions.demoSessionsMtimeMs
            ) {
              return;
            }
            const raw = fs.readFileSync(filePath, "utf8");
            if (!raw.trim()) return;
            const parsed = JSON.parse(raw) as Partial<PersistedDemoSessionsPayload>;
            const nextActive = new Map<string, SessionRecord>();
            if (parsed.active && typeof parsed.active === "object") {
              for (const [sid, rec] of Object.entries(parsed.active)) {
                if (rec && typeof rec.exp === "number" && typeof rec.role === "string") {
                  nextActive.set(sid, rec);
                }
              }
            }
            const nextRevoked = new Set<string>(
              Array.isArray(parsed.revoked) ? parsed.revoked : []
            );
            globalForSessions.activeDemoSessions = nextActive;
            globalForSessions.revokedDemoSessionIds = nextRevoked;
            globalForSessions.demoSessionsMtimeMs = stat.mtimeMs;
          } catch {
            // Keep existing in-memory state if disk read/parse races
          }
        }

        function persistSessionsToDisk(): void {
          const mods = getNodeModules();
          const filePath = resolveSessionStoreFilePath();
          if (!mods || !filePath) return;
          const { fs } = mods;

          const activeObj: Record<string, SessionRecord> = {};
          const active = globalForSessions.activeDemoSessions || new Map<string, SessionRecord>();
          const nowSec = Math.floor(Date.now() / 1000);
          for (const [sid, rec] of active.entries()) {
            if (rec.exp > nowSec) {
              activeObj[sid] = rec;
            }
          }

          const revokedArr = Array.from(
            globalForSessions.revokedDemoSessionIds || new Set<string>()
          ).slice(-500);

          const payload: PersistedDemoSessionsPayload = {
            active: activeObj,
            revoked: revokedArr,
          };

          const serialized = JSON.stringify(payload);
          const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
          try {
            fs.writeFileSync(tmpPath, serialized, "utf8");
            try {
              fs.renameSync(tmpPath, filePath);
            } catch {
              fs.writeFileSync(filePath, serialized, "utf8");
              try {
                fs.unlinkSync(tmpPath);
              } catch {
                // ignore cleanup failure
              }
            }
            globalForSessions.demoSessionsMtimeMs = fs.statSync(filePath).mtimeMs;
          } catch {
            try {
              if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
            } catch {
              // ignore cleanup failure
            }
          }
        }

        export function getActiveSessionMap(): Map<string, SessionRecord> {
          syncSessionsFromDisk();
          return globalForSessions.activeDemoSessions!;
        }

        export function getRevokedSessionSet(): Set<string> {
          syncSessionsFromDisk();
          return globalForSessions.revokedDemoSessionIds!;
        }

        export function registerDemoSession(sid: string, role: UserRole, exp: number): void {
          syncSessionsFromDisk();
          const active = globalForSessions.activeDemoSessions!;
          const revoked = globalForSessions.revokedDemoSessionIds!;
          active.set(sid, {
            role,
            exp,
            createdAt: Math.floor(Date.now() / 1000),
          });
          revoked.delete(sid);
          persistSessionsToDisk();
        }

        export function revokeDemoSession(sid: string): void {
          syncSessionsFromDisk();
          const active = globalForSessions.activeDemoSessions!;
          const revoked = globalForSessions.revokedDemoSessionIds!;
          active.delete(sid);
          revoked.add(sid);
          persistSessionsToDisk();
        }

        export function isDemoSessionActiveLocally(sid: string): boolean {
          syncSessionsFromDisk();
          const revoked = globalForSessions.revokedDemoSessionIds!;
          if (revoked.has(sid)) {
            return false;
          }
          const active = globalForSessions.activeDemoSessions!;
          const session = active.get(sid);
          if (!session) {
            return false;
          }
          if (session.exp <= Math.floor(Date.now() / 1000)) {
            active.delete(sid);
            revoked.add(sid);
            persistSessionsToDisk();
            return false;
          }
          return true;
        }

        export function clearAllDemoSessions(): void {
          if (!globalForSessions.activeDemoSessions) {
            globalForSessions.activeDemoSessions = new Map<string, SessionRecord>();
          } else {
            globalForSessions.activeDemoSessions.clear();
          }
          if (!globalForSessions.revokedDemoSessionIds) {
            globalForSessions.revokedDemoSessionIds = new Set<string>();
          } else {
            globalForSessions.revokedDemoSessionIds.clear();
          }
          persistSessionsToDisk();
        }

        // ==============================================================================
        // Cryptographic Token Signing and Verification (Web Crypto HMAC-SHA256)
        // ==============================================================================

        function toBase64Url(buffer: ArrayBuffer | Uint8Array): string {
          const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
          let binary = "";
          for (let i = 0; i < bytes.byteLength; i++) {
            binary += String.fromCharCode(bytes[i]);
          }
          const base64 = btoa(binary);
          return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
        }

        function fromBase64Url(base64url: string): Uint8Array {
          let base64 = base64url.replace(/-/g, "+").replace(/_/g, "/");
          while (base64.length % 4) {
            base64 += "=";
          }
          const binary = atob(base64);
          const buffer = new ArrayBuffer(binary.length);
          const bytes = new Uint8Array(buffer);
          for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
          }
          return bytes;
        }

        async function getCryptoKey(secret: string): Promise<CryptoKey> {
          const encoder = new TextEncoder();
          return await crypto.subtle.importKey(
            "raw",
            encoder.encode(secret),
            { name: "HMAC", hash: "SHA-256" },
            false,
            ["sign", "verify"]
          );
        }

        /**
         * Safely decodes a demo token's payload without verifying its cryptographic signature.
         * Used exclusively for session identification during logout/revocation.
         */
        export function decodeDemoTokenUnverified(token: string | null | undefined): DemoSessionPayload | null {
          if (!token || typeof token !== "string") return null;
          const parts = token.split(".");
          if (parts.length !== 2) return null;
          try {
            const payloadBytes = fromBase64Url(parts[0]);
            const payloadJson = new TextDecoder().decode(payloadBytes);
            return JSON.parse(payloadJson) as DemoSessionPayload;
          } catch {
            return null;
          }
        }

        /**
         * Creates a server-signed, tamper-evident demo session token with a unique session ID (sid).
         * Registers the session in the server-side active registry.
         * Returns null if demo auth is disallowed in the current environment.
         */
        export async function createDemoSessionToken(role: UserRole): Promise<string | null> {
          if (!isDemoAuthAllowed()) {
            return null;
          }

          if (!ALLOWED_DEMO_ROLES.includes(role)) {
            return null;
          }

          const secret = getDemoSecretKey();
          if (!secret) {
            return null;
          }

          const persona = DEMO_PERSONAS[role];
          const now = Math.floor(Date.now() / 1000);
          const exp = now + 8 * 60 * 60; // 8-hour lifetime
          const sid = crypto.randomUUID();

          const payload: DemoSessionPayload = {
            sid,
            role,
            name: persona.name,
            email: persona.email,
            userId: persona.userId,
            iat: now,
            exp,
          };

          // Register session in local registry
          registerDemoSession(sid, role, exp);

          const encoder = new TextEncoder();
          const payloadBytes = encoder.encode(JSON.stringify(payload));
          const encodedPayload = toBase64Url(payloadBytes);

          const cryptoKey = await getCryptoKey(secret);
          const signatureBytes = await crypto.subtle.sign(
            "HMAC",
            cryptoKey,
            encoder.encode(encodedPayload)
          );
          const encodedSignature = toBase64Url(signatureBytes);

          return `${encodedPayload}.${encodedSignature}`;
        }

        /**
         * Cryptographically verifies a server-issued demo session token.
         * Validates HMAC-SHA256 signature, expiration, role allowlist, and server-side revocation status.
         *
         * If requestOrigin is provided (e.g. from Edge Middleware), queries the internal API route
         * /api/auth/demo-session?sid=<sid> to verify server-side revocation across isolates.
         * If requestOrigin is omitted (Node.js runtime), verifies revocation directly from local registry.
         */
        export async function verifyDemoSessionToken(
  token: string | null | undefined,
          requestOrigin?: string
        ): Promise<DemoSessionPayload | null> {
          if (!isDemoAuthAllowed()) {
            return null;
          }

          if (!token || typeof token !== "string") {
            return null;
          }

          const parts = token.split(".");
          if (parts.length !== 2) {
            return null;
          }

          const [encodedPayload, encodedSignature] = parts;
          if (!encodedPayload || !encodedSignature) {
            return null;
          }

          const secret = getDemoSecretKey();
          if (!secret) {
            return null;
          }

          try {
            const encoder = new TextEncoder();
            const cryptoKey = await getCryptoKey(secret);
            const signatureBytes = fromBase64Url(encodedSignature);

            const isVerified = await crypto.subtle.verify(
              "HMAC",
              cryptoKey,
              signatureBytes.buffer as ArrayBuffer,
              encoder.encode(encodedPayload)
            );

            if (!isVerified) {
              return null;
            }

            const payloadBytes = fromBase64Url(encodedPayload);
            const decoder = new TextDecoder();
            const payloadJson = decoder.decode(payloadBytes);
            const payload = JSON.parse(payloadJson) as DemoSessionPayload;

            // Validate sid exists
            if (!payload.sid || typeof payload.sid !== "string") {
              return null;
            }

            // Validate role allowlist
            if (!ALLOWED_DEMO_ROLES.includes(payload.role)) {
              return null;
            }

            // Validate expiration
            const now = Math.floor(Date.now() / 1000);
            if (!payload.exp || payload.exp <= now) {
              return null;
            }

            // Validate server-side revocation state
            if (requestOrigin) {
              const url = `${requestOrigin}/api/auth/demo-session?sid=${encodeURIComponent(payload.sid)}`;
              for (let attempt = 0; attempt < 2; attempt++) {
                const controller = new AbortController();
                const timeoutId = setTimeout(() => controller.abort(), 5000);
                try {
                  const res = await fetch(url, {
                    signal: controller.signal,
                    headers: { "x-internal-auth": "1" },
                    cache: "no-store",
                  });
                  clearTimeout(timeoutId);

                  if (!res.ok) {
                    return null;
                  }

                  const data = await res.json();
                  if (!data || data.active !== true) {
                    return null;
                  }
                  break;
                } catch {
                  clearTimeout(timeoutId);
                  if (attempt === 1) {
                    // Internal fetch failed or timed out after retry: fail closed
                    return null;
                  }
                }
              }
            } else {
              if (!isDemoSessionActiveLocally(payload.sid)) {
                return null;
              }
            }

            return payload;
          } catch {
            return null;
          }
        }
