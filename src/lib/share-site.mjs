// The address used in links that get sent to other people (Dec 26, Jamie: "the links open the live site so the new
// features dont exist on the receiving side"). Live: the page you're on. Staging: always the separate Firebase test
// address, never the GitHub one, because the live app lives on that same GitHub address and a phone with the live app
// installed may open the link there.
// The address belongs to the "staging" preview channel; every push renews it (it lapses 30 days after the last one).
export const STAGING_SITE = "https://diamond-athletics--staging-0r11mywd.web.app/staging/";
export const IS_STAGING = typeof __STAGING__ !== "undefined" && __STAGING__; // set by build.mjs

// file: "" = the page you're on, or e.g. "basepath.html" beside it
export function sharePage(file = "", loc = window.location, staging = IS_STAGING) {
  const here = new URL(file || loc.pathname, loc.href);
  if (!staging || !/\.github\.io$/i.test(here.hostname)) return here.origin + here.pathname;
  const page = here.pathname.split("/").pop();
  return STAGING_SITE + (page === "index.html" ? "" : page);
}
