/**
 * বাংলা মন্তব্য: সাধারণ ইউজারদের জন্য অটো মডেল রাউটিং সবসময় চালু; অ্যাডমিন চাইলে ম্যানুয়াল করতে পারেন।
 */
export function isAutoModelRoutingActive(
  savedPreference: boolean | undefined,
  currentRole: string | undefined
): boolean {
  if (currentRole === 'admin') {
    return savedPreference !== false;
  }
  return true;
}
