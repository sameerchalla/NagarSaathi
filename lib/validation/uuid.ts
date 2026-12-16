import { z } from "zod";

/**
 * Matches any PostgreSQL-valid UUID (8-4-4-4-12 hex digits), including
 * seed/demo UUIDs (e.g. a0000000-... / c0000000-...) that Zod v4's strict
 * RFC-4122 z.string().uuid() rejects.
 */
export const POSTGRES_UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isPostgresUuid(value: string): boolean {
  return POSTGRES_UUID_REGEX.test(value);
}

export function postgresUuidSchema(message = "Invalid UUID") {
  return z.string().regex(POSTGRES_UUID_REGEX, message);
}
