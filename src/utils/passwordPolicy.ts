export interface PasswordPolicyResult {
  valid: boolean;
  reason?: string;
  errors: string[];
}

const MIN_LENGTH = 8;
const MAX_LENGTH = 128;

export function validateSignupPassword(password: string): PasswordPolicyResult {
  const value = String(password || '');
  const errors: string[] = [];

  if (value.length < MIN_LENGTH) {
    errors.push(`Password must be at least ${MIN_LENGTH} characters long.`);
  }
  if (value.length > MAX_LENGTH) {
    errors.push(`Password must be at most ${MAX_LENGTH} characters long.`);
  }
  if (!/[a-zA-Z]/.test(value)) {
    errors.push('Password must include at least one letter.');
  }
  if (!/\d/.test(value)) {
    errors.push('Password must include at least one number.');
  }

  return {
    valid: errors.length === 0,
    reason: errors[0],
    errors,
  };
}
