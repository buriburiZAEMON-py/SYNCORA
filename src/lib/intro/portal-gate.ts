/**
 * Runs before the portal is painted: it plays every time the app starts (opening it,
 * reloading, coming back from Google sign-in), never with reduce motion. Moving between
 * pages inside the app does not replay it (the layout stays mounted). Fixed text, no user
 * data, so it is safe to inline.
 */
export const PORTAL_GATE = `(function(){try{if(matchMedia("(prefers-reduced-motion: reduce)").matches){document.documentElement.dataset.portal="skip"}}catch(e){document.documentElement.dataset.portal="skip"}})();`;
