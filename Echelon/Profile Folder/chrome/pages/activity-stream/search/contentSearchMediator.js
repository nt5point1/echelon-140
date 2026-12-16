/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

(() => {
  const { ContentSearch } = ChromeUtils.importESModule(
    "chrome://userchrome/content/pages/activity-stream/lib/ContentSearch.sys.mjs"
  );
  const client = {
    // Resolve the current embedder even if the tab moved to another window.
    get browser() {
      return window.browsingContext.embedderElement;
    },
    handleEvent(event) {
      ContentSearch.receiveMessage(this, event.detail);
    },
    reply(message) {
      window.dispatchEvent(new CustomEvent("ContentSearchService", {
        detail: window.structuredClone(message),
      }));
    },
  };
  ContentSearch.register(client);
  window.addEventListener("ContentSearchClient", client);
  window.addEventListener("unload", () => {
    window.removeEventListener("ContentSearchClient", client);
    ContentSearch.unregister(client);
  }, { once: true });
})();
