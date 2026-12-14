// ==UserScript==
// @name           Echelon :: Author Sheet
// @namespace      userChrome_Author_Sheet_CSS
// @version        0.0.6
// @description    Load userChrome.au.css as an author sheet in each browser window.
// @include        main
// ==/UserScript==

window.windowUtils.loadSheetUsingURIString(
  "chrome://userChrome/content/userChrome.au.css",
  Ci.nsIDOMWindowUtils.AUTHOR_SHEET
);