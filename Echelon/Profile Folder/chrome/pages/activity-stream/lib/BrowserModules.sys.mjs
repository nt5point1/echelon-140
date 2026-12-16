/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import {PlacesUtils} from "resource://gre/modules/PlacesUtils.sys.mjs";

// Browser modules whose location depends on the Firefox version. Never import
// moz-src: URLs statically: Firefox 128 doesn't have them and crashes on them.
function importFirst(...urls) {
  for (const url of urls.slice(0, -1)) {
    try {
      return ChromeUtils.importESModule(url);
    } catch (e) {}
  }
  return ChromeUtils.importESModule(urls.at(-1));
}

const modules = {};
ChromeUtils.defineLazyGetter(modules, "SearchService", () => Services.search ??
  ChromeUtils.importESModule("moz-src:///toolkit/components/search/SearchService.sys.mjs").SearchService);
ChromeUtils.defineLazyGetter(modules, "SearchSuggestionController", () => importFirst(
  "resource://gre/modules/SearchSuggestionController.sys.mjs",
  "moz-src:///toolkit/components/search/SearchSuggestionController.sys.mjs"
).SearchSuggestionController);
ChromeUtils.defineLazyGetter(modules, "ShellService", () => importFirst(
  "resource:///modules/ShellService.sys.mjs",
  "moz-src:///browser/components/shell/ShellService.sys.mjs"
).ShellService);

// Frecency of one non-typed visit from the given number of days ago.
function singleVisitFrecency(days) {
  const {history} = PlacesUtils;
  // Firefox 140 and older score visits in fixed steps, like Firefox 57.
  return history.pageFrecencyThreshold?.(days, 1, false) ?? (days <= 4 ? 100 : 70);
}

export {modules as BrowserModules, singleVisitFrecency};
