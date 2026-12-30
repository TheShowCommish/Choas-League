// Owner cut-out photos. The subject is cut from the background and squared on
// transparency by scripts/process-avatars.py, then served from
// public/wrapped/avatars/<teamId>.png. Only the teams listed here have a photo;
// everyone else falls back to their league icon or initials.
const WITH_AVATAR = new Set<number>([1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 13]);

// Bump whenever a photo file changes, so browsers drop the copy they saved.
const PHOTO_VERSION = 3;

/** Full cut-out photo (whole subject) — for hero / main-focus slides. */
export function ownerAvatar(teamId: number | null | undefined): string | null {
  return teamId != null && WITH_AVATAR.has(teamId) ? `/wrapped/avatars/${teamId}.png?v=${PHOTO_VERSION}` : null;
}

/** Tight face crop — for small circular spots (the .500 race, all-league dots). */
export function ownerFace(teamId: number | null | undefined): string | null {
  return teamId != null && WITH_AVATAR.has(teamId) ? `/wrapped/avatars/${teamId}-face.png?v=${PHOTO_VERSION}` : null;
}

export function hasAvatar(teamId: number | null | undefined): boolean {
  return teamId != null && WITH_AVATAR.has(teamId);
}
