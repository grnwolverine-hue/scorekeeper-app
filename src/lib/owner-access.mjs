// Owner pass (Dec 15, Jamie): owner emails skip every paywall (Coach and Player Core) on every team.
// The owner's email is built in; more people can be added without a code change by listing their
// emails in config/appSettings.ownerEmails (Firebase Console; clients can't write config/).
// This only opens the app's own paywall screens. Firestore rules still decide what can be written
// (e.g. creating a league still needs an allowlist entry).

export const OWNER_EMAILS = Object.freeze(["greenwolverine@hotmail.ca"]);

const clean = (e) => (typeof e === "string" ? e.trim().toLowerCase() : "");

export function isOwnerEmail(email, extra) {
  const e = clean(email);
  if (!e) return false;
  if (OWNER_EMAILS.includes(e)) return true;
  return Array.isArray(extra) && extra.some((x) => clean(x) === e);
}

// Owner check for a Firebase user (anonymous sessions never count).
export const isOwnerUser = (user, extra) => !!user && !user.isAnonymous && isOwnerEmail(user.email, extra);
