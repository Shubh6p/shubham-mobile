export function getErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const stripped = raw.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/i, '').trim();

  // Handle serialized ZodError array messages cleanly
  if (stripped.startsWith('[')) {
    try {
      const parsed = JSON.parse(stripped) as Array<{ message?: string }>;
      if (Array.isArray(parsed) && parsed[0]?.message) {
        return parsed.map((p) => p.message).filter(Boolean).join('; ');
      }
    } catch {
      // Fallback to stripped message
    }
  }

  return stripped || 'An unexpected error occurred.';
}

