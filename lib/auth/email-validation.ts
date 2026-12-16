import { z } from "zod";

const ZOD_EMAIL_SCHEMA = z.string().trim().email();

const DISALLOWED_METACHARACTERS = new Set([
  "<",
  ">",
  "'",
  '"',
  "`",
  ";",
  "(",
  ")",
  "\\",
  "{",
  "}",
  "[",
  "]",
  "|",
  ",",
  ":",
  "=",
  "&",
  "$",
  "?",
  "*",
]);

const SAFE_LOCAL_PART_REGEX = /^[a-z0-9](?:[a-z0-9._+-]*[a-z0-9])?$/;
const SAFE_DOMAIN_LABEL_REGEX = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const VALID_TLD_REGEX = /^[a-z]{2,}$/;

export type EmailValidationResult =
  | { valid: true; email: string }
  | { valid: false; error: string };

/**
 * Validates and normalizes an email address using Zod email parsing plus
 * strict RFC-safe structural checks and HTML/SQL/shell metacharacter rejection.
 */
export function validateProvisioningEmail(
  rawEmail: unknown
): EmailValidationResult {
  if (typeof rawEmail !== "string") {
    return { valid: false, error: "Please provide a valid email address." };
  }

  const normalized = rawEmail.trim().toLowerCase();
  if (!normalized || normalized.length > 254) {
    return { valid: false, error: "Please provide a valid email address." };
  }

  // Reject whitespace, ASCII control characters, and dangerous HTML/SQL/shell metacharacters
  for (let i = 0; i < normalized.length; i++) {
    const code = normalized.charCodeAt(i);
    if (code <= 32 || code === 127) {
      return { valid: false, error: "Please provide a valid email address." };
    }
    if (DISALLOWED_METACHARACTERS.has(normalized[i])) {
      return { valid: false, error: "Please provide a valid email address." };
    }
  }

  if (normalized.includes("..")) {
    return { valid: false, error: "Please provide a valid email address." };
  }

  if (!ZOD_EMAIL_SCHEMA.safeParse(normalized).success) {
    return { valid: false, error: "Please provide a valid email address." };
  }

  const parts = normalized.split("@");
  if (parts.length !== 2) {
    return { valid: false, error: "Please provide a valid email address." };
  }

  const [localPart, domainPart] = parts;
  if (
    !localPart ||
    localPart.length > 64 ||
    !SAFE_LOCAL_PART_REGEX.test(localPart)
  ) {
    return { valid: false, error: "Please provide a valid email address." };
  }

  if (!domainPart || domainPart.length > 253) {
    return { valid: false, error: "Please provide a valid email address." };
  }

  const domainLabels = domainPart.split(".");
  if (domainLabels.length < 2) {
    return { valid: false, error: "Please provide a valid email address." };
  }

  for (const label of domainLabels) {
    if (
      !label ||
      label.length > 63 ||
      !SAFE_DOMAIN_LABEL_REGEX.test(label)
    ) {
      return { valid: false, error: "Please provide a valid email address." };
    }
  }

  const tld = domainLabels[domainLabels.length - 1];
  if (!VALID_TLD_REGEX.test(tld)) {
    return { valid: false, error: "Please provide a valid email address." };
  }

  return { valid: true, email: normalized };
}
