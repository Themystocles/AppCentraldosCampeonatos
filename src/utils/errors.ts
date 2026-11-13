type SupabaseErrorLike = {
  code?: unknown;
  details?: unknown;
  hint?: unknown;
  message?: unknown;
  status?: unknown;
};

export function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  if (!error || typeof error !== 'object') {
    return fallback;
  }

  const candidate = error as SupabaseErrorLike;
  const message =
    typeof candidate.message === 'string' ? candidate.message.trim() : '';
  if (!message) {
    return fallback;
  }

  const code = typeof candidate.code === 'string' ? candidate.code.trim() : '';
  const status =
    typeof candidate.status === 'number' ? `HTTP ${candidate.status}` : '';
  const details =
    typeof candidate.details === 'string' ? candidate.details.trim() : '';
  const hint = typeof candidate.hint === 'string' ? candidate.hint.trim() : '';
  const metadata = [status, code, details, hint].filter(Boolean).join(' · ');

  return metadata ? `${message} (${metadata})` : message;
}
