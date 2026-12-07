/**
 * Escapes HTML special characters to prevent stored/reflected XSS.
 */
export function sanitizeText(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;")
    .trim();
}

/**
 * Validates that a filename contains no path traversal sequences.
 */
export function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/\.{2,}/g, ".");
}

/**
 * Detects suspicious SQL/NoSQL/script injection patterns for defense-in-depth logging.
 */
export function hasSuspiciousInjectionPattern(input: string): boolean {
  const patterns = [
    /<script\b[^>]*>/i,
    /javascript:/i,
    /\b(UNION\s+SELECT|DROP\s+TABLE|;\s*DELETE\s+FROM)\b/i,
    /\$\{.*\}/,
  ];
  return patterns.some((re) => re.test(input));
}
