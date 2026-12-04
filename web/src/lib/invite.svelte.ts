// The invite sheet: opened from the masthead's Invite button, and after a member
// publishes a list for the first time (when inviting is most on their mind).
export const inviteSheet = $state({ open: false, reason: 'menu' as 'menu' | 'published' });

export function openInvite(reason: 'menu' | 'published' = 'menu') {
  inviteSheet.reason = reason;
  inviteSheet.open = true;
}
