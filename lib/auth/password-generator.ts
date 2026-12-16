import { randomInt } from "crypto";

export const PASSWORD_CHARSETS = {
  uppercase: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  lowercase: "abcdefghijklmnopqrstuvwxyz",
  digits: "0123456789",
  symbols: "!@#$%^&*()_+-=[]{}|;:,.<>?",
} as const;

export const ALL_PASSWORD_CHARS =
  PASSWORD_CHARSETS.uppercase +
  PASSWORD_CHARSETS.lowercase +
  PASSWORD_CHARSETS.digits +
  PASSWORD_CHARSETS.symbols;

/**
 * Generates a cryptographically secure temporary password using CSPRNG (`crypto.randomInt`).
 *
 * Requirements:
 * - Length: 16 to 20 characters (default: 16)
 * - Enforces at least 2 characters from each category:
 *   - Uppercase letters (A-Z)
 *   - Lowercase letters (a-z)
 *   - Digits (0-9)
 *   - Special symbols (!@#$%^&*()_+-=[]{}|;:,.<>?)
 * - Remaining characters are chosen uniformly at random from the full pool.
 * - Entire character array is shuffled using an unbiased Fisher-Yates shuffle with `randomInt`.
 *
 * @param length Desired password length (must be between 16 and 20, default: 16)
 * @returns Cryptographically secure temporary password string
 */
export function generateTemporaryPassword(length: number = 16): string {
  if (typeof length !== "number" || isNaN(length)) {
    length = 16;
  }

  if (length < 16 || length > 20) {
    throw new Error(`Password length must be between 16 and 20 characters. Received: ${length}`);
  }

  const chars: string[] = [];

  // Guarantee at least 2 characters from each character pool
  for (let i = 0; i < 2; i++) {
    chars.push(PASSWORD_CHARSETS.uppercase[randomInt(0, PASSWORD_CHARSETS.uppercase.length)]);
    chars.push(PASSWORD_CHARSETS.lowercase[randomInt(0, PASSWORD_CHARSETS.lowercase.length)]);
    chars.push(PASSWORD_CHARSETS.digits[randomInt(0, PASSWORD_CHARSETS.digits.length)]);
    chars.push(PASSWORD_CHARSETS.symbols[randomInt(0, PASSWORD_CHARSETS.symbols.length)]);
  }

  // Fill the remaining slots uniformly from the combined character pool
  const remainingCount = length - chars.length;
  for (let i = 0; i < remainingCount; i++) {
    chars.push(ALL_PASSWORD_CHARS[randomInt(0, ALL_PASSWORD_CHARS.length)]);
  }

  // Unbiased Fisher-Yates shuffle using crypto.randomInt
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    const temp = chars[i];
    chars[i] = chars[j];
    chars[j] = temp;
  }

  return chars.join("");
}

export interface PasswordPolicyValidationResult {
  isValid: boolean;
  errors: string[];
}

/**
 * Validates a password against NagarSaathi's password policy.
 *
 * Requirements:
 * - Minimum length: 8 characters
 * - At least 1 uppercase letter (A-Z)
 * - At least 1 lowercase letter (a-z)
 * - At least 1 digit (0-9)
 * - At least 1 special character (!@#$%^&*()_+-=[]{}|;:,.<>?)
 *
 * @param password Password string to validate
 * @returns Object with `isValid` boolean and descriptive `errors` array
 */
export function validatePasswordPolicy(password: string): PasswordPolicyValidationResult {
  const errors: string[] = [];

  if (!password || typeof password !== "string") {
    return {
      isValid: false,
      errors: ["Password is required."],
    };
  }

  if (password.length < 8) {
    errors.push("Password must be at least 8 characters long.");
  }

  if (password.length > 128) {
    errors.push("Password must not exceed 128 characters.");
  }

  if (!/[A-Z]/.test(password)) {
    errors.push("Password must contain at least one uppercase letter (A-Z).");
  }

  if (!/[a-z]/.test(password)) {
    errors.push("Password must contain at least one lowercase letter (a-z).");
  }

  if (!/[0-9]/.test(password)) {
    errors.push("Password must contain at least one digit (0-9).");
  }

  if (!/[!@#$%^&*()_+\-=[\]{}|;:,.<>?]/.test(password)) {
    errors.push("Password must contain at least one special symbol (!@#$%^&*()_+-=[]{}|;:,.<>?).");
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}
