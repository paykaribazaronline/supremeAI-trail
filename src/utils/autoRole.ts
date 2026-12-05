import { SYSTEM_ROLES } from '../data/roles';
import type { RolePersona } from '../types';

/**
 * বাংলা মন্তব্য: ইউজারের মেসেজের ধরন বুঝে উপযুক্ত রোল পার্সোনা স্বয়ংক্রিয়ভাবে বেছে নেয়।
 */
export function pickAutoRole(promptText: string): RolePersona {
  const lower = String(promptText || '').toLowerCase();
  const findRole = (predicate: (r: RolePersona) => boolean) =>
    SYSTEM_ROLES.find(predicate) ?? SYSTEM_ROLES[0];

  if (/\b(react|nextjs|next\.js|fullstack|full-stack|tailwind|html|css|website|web app|landing page|dashboard|অ্যাপ|ওয়েবসাইট|ওয়েবসাইট)\b/i.test(lower)) {
    return findRole((r) => /full.?stack|architect|engineer|developer/i.test(`${r.id} ${r.name}`));
  }
  if (/\b(bug|fix|error|stack trace|debug|refactor|typescript|python|rust|sql|regex|api|code|কোড|বাগ|এরর)\b/i.test(lower)) {
    return findRole((r) => /code|dev|engineer|debug/i.test(`${r.id} ${r.name}`));
  }
  if (/\b(story|poem|essay|blog|copywriting|rewrite|translate|গল্প|কবিতা|রচনা|অনুবাদ|লিখে দাও)\b/i.test(lower)) {
    return findRole((r) => /writ|creat|content|editor/i.test(`${r.id} ${r.name}`));
  }
  if (/\b(research|analyze|compare|report|citations|গবেষণা|বিশ্লেষণ|রিপোর্ট)\b/i.test(lower)) {
    return findRole((r) => /research|analyst/i.test(`${r.id} ${r.name}`));
  }
  return SYSTEM_ROLES[0];
}
