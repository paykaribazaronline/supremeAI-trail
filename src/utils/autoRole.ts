import { SYSTEM_ROLES } from '../data/roles';
import type { RolePersona } from '../types';

const ROLE_PATTERNS: Array<{ match: RegExp; roleHints: string[] }> = [
  {
    match: /\b(code|bug|debug|typescript|javascript|python|rust|react|sql|api|regex|refactor|docker|git|compile|test|function|component)\b/i,
    roleHints: ['coder', 'developer', 'engineer', 'architect'],
  },
  {
    match: /\b(research|paper|citation|compare|analysis|analyze|benchmark|market|report|sources|study)\b/i,
    roleHints: ['research', 'analyst', 'scientist'],
  },
  {
    match: /\b(write|essay|story|poem|blog|email|copywriting|translate|grammar|গল্প|কবিতা|রচনা)\b/i,
    roleHints: ['writer', 'creative', 'editor'],
  },
  {
    match: /\b(security|audit|vulnerability|cve|owasp|pentest|xss|csrf|rbac|auth|encryption)\b/i,
    roleHints: ['security', 'auditor', 'architect'],
  },
];

export function pickAutoRole(promptText: string, roles: RolePersona[] = SYSTEM_ROLES): RolePersona {
  const list = roles.length > 0 ? roles : SYSTEM_ROLES;
  const text = String(promptText || '').trim();
  if (!text) return list[0];

  for (const rule of ROLE_PATTERNS) {
    if (rule.match.test(text)) {
      const hit = list.find((r) => {
        const hay = `${r.id} ${r.name} ${r.description || ''}`.toLowerCase();
        return rule.roleHints.some((hint) => hay.includes(hint));
      });
      if (hit) return hit;
    }
  }
  return list[0];
}
