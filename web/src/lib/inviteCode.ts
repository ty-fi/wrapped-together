/** An invite code from what someone typed or pasted: the code itself, or a whole invite link. */
export function inviteCodeFrom(input: string): string {
  const s = input.trim();
  const m = s.match(/\/i\/([^/?#\s]+)/);
  return (m?.[1] ? decodeURIComponent(m[1]) : s).toUpperCase();
}
