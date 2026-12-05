export interface PasswordValidationResult {
  valid: boolean;
  error?: string;
  reasons: string[];
}

/**
 * বাংলা মন্তব্য: সাইনআপ পাসওয়ার্ডের ন্যূনতম নিরাপত্তা নীতি যাচাই করে।
 */
export function validateSignupPassword(password: string): PasswordValidationResult {
  const value = typeof password === 'string' ? password : '';
  const reasons: string[] = [];

  if (value.length < 8) {
    reasons.push('Password must be at least 8 characters long.');
  }
  if (value.length > 128) {
    reasons.push('Password must be 128 characters or fewer.');
  }
  if (!/[A-Za-z]/.test(value)) {
    reasons.push('Password must include at least one letter.');
  }
  if (!/\d/.test(value)) {
    reasons.push('Password must include at least one number.');
  }

  return {
    valid: reasons.length === 0,
    error: reasons[0],
    reasons,
  };
}
