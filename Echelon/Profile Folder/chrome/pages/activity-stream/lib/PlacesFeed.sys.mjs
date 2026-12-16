/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import {actionCreators as ac, actionTypes as at} from "chrome://userchrome/content/pages/activity-stream/common/Actions.sys.mjs";

import {NewTabUtils} from "resource://gre/modules/NewTabUtils.sys.mjs";
import {ActivityStreamLinks, ActivityStreamProvider} from "chrome://userchrome/content/pages/activity-stream/lib/ActivityStreamLinks.sys.mjs";
import {PlacesUtils} from "resource://gre/modules/PlacesUtils.sys.mjs";

import {BrowserUtils} from "resource://gre/modules/BrowserUtils.sys.mjs";

const LINK_BLOCKED_EVENT = "newtab-linkBlocked";
const EVENTS = ["history-cleared", "page-removed", "bookmark-added", "bookmark-removed",
  "bookmark-url-changed", "bookmark-title-changed"];

class PlacesFeed {
  constructor() {
    this.handlePlacesEvent = this.handlePlacesEvent.bind(this);
  }

  addObservers() {
    // The shared blocked-links observer expects each provider cache to exist.
    NewTabUtils.init();
    NewTabUtils.links.populateCache();
    PlacesUtils.observers.addListener(EVENTS, this.handlePlacesEvent);
    Services.obs.addObserver(this, LINK_BLOCKED_EVENT);
  }

  removeObservers() {
    PlacesUtils.observers.removeListener(EVENTS, this.handlePlacesEvent);
    Services.obs.removeObserver(this, LINK_BLOCKED_EVENT);
  }

  handlePlacesEvent(events) {
    const removed = [];
    for (const {type, url, itemType, guid, title, dateAdded, isRemovedFromStore} of events) {
      if (type === "history-cleared") {
        this.store.dispatch(ac.BroadcastToContent({type: at.PLACES_HISTORY_CLEARED}));
      } else if (type === "page-removed") {
        if (isRemovedFromStore) {
          removed.push(url);
        }
      } else if (itemType === PlacesUtils.bookmarks.TYPE_BOOKMARK) {
        if (type === "bookmark-added") {
          this.store.dispatch(ac.BroadcastToContent({
            type: at.PLACES_BOOKMARK_ADDED,
            data: {bookmarkGuid: guid, bookmarkTitle: title, dateAdded: dateAdded * 1000, url}
          }));
        } else if (type === "bookmark-removed") {
          this.store.dispatch(ac.BroadcastToContent({
            type: at.PLACES_BOOKMARK_REMOVED,
            data: {bookmarkGuid: guid, url}
          }));
        } else {
          this.bookmarkChanged(guid);
        }
      }
    }
    if (removed.length) {
      this.store.dispatch(ac.BroadcastToContent({type: at.PLACES_LINKS_DELETED, data: removed}));
    }
  }

  async bookmarkChanged(guid) {
    const data = await ActivityStreamProvider.getBookmark(guid);
    if (data) {
      this.store.dispatch(ac.BroadcastToContent({type: at.PLACES_BOOKMARK_CHANGED, data}));
    }
  }

  observe(subject, topic, value) {
    if (topic === LINK_BLOCKED_EVENT) {
      // NewTabUtils notifies before it updates the block list and unpins.
      Services.tm.dispatchToMainThread(() => {
        this.store.dispatch(ac.BroadcastToContent({
          type: at.PLACES_LINK_BLOCKED,
          data: {url: value}
        }));
      });
    }
  }

  openLink(action, where, isPrivate = false) {
    const {browser} = action._target;
    const {event, url, referrer} = action.data;
    const uri = Services.io.newURI(url);
    if (!uri.schemeIs("https") && !uri.schemeIs("http")) {
      throw new Error(`Unsupported Activity Stream link: ${uri.scheme}`);
    }
    const params = {private: isPrivate, targetBrowser: browser};
    if (referrer) {
      const ReferrerInfo = Components.Constructor("@mozilla.org/referrer-info;1", "nsIReferrerInfo", "init");
      params.referrerInfo = new ReferrerInfo(Ci.nsIReferrerInfo.UNSAFE_URL, true, Services.io.newURI(referrer));
    }
    browser.ownerDocument.defaultView.openTrustedLinkIn(url, where || BrowserUtils.whereToOpenLink(event), params);
  }

  onAction(action) {
    switch (action.type) {
      case at.INIT:
        // Briefly avoid loading services for observing for better startup timing
        this.addObservers();
        break;
      case at.UNINIT:
        this.removeObservers();
        break;
      case at.BLOCK_URL:
        ActivityStreamLinks.blockURL({url: action.data});
        break;
      case at.BOOKMARK_URL:
        ActivityStreamLinks.addBookmark(action.data, action._target.browser.ownerDocument.defaultView);
        break;
      case at.DELETE_BOOKMARK_BY_ID:
        ActivityStreamLinks.deleteBookmark(action.data);
        break;
      case at.DELETE_HISTORY_URL: {
        const {url, forceBlock} = action.data;
        ActivityStreamLinks.deleteHistoryEntry(url);
        if (forceBlock) {
          ActivityStreamLinks.blockURL({url});
        }
        break;
      }
      case at.OPEN_NEW_WINDOW:
        this.openLink(action, "window");
        break;
      case at.OPEN_PRIVATE_WINDOW:
        this.openLink(action, "window", true);
        break;
      case at.SAVE_TO_POCKET:
        console.error("Save to Pocket is no longer available in this browser.");
        break;
      case at.OPEN_LINK:
        this.openLink(action);
        break;
    }
  }
}

export {PlacesFeed};
