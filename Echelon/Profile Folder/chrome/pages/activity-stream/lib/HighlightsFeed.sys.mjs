/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import {actionTypes as at} from "chrome://userchrome/content/pages/activity-stream/common/Actions.sys.mjs";

import {shortURL} from "chrome://userchrome/content/pages/activity-stream/lib/ShortURL.sys.mjs";
import {SectionsManager} from "chrome://userchrome/content/pages/activity-stream/lib/SectionsManager.sys.mjs";
import {topSitesLimit} from "chrome://userchrome/content/pages/activity-stream/common/Reducers.sys.mjs";
import {Dedupe} from "chrome://userchrome/content/pages/activity-stream/common/Dedupe.sys.mjs";

import {filterAdult} from "chrome://userchrome/content/pages/activity-stream/lib/FilterAdult.sys.mjs";
import {LinksCache} from "chrome://userchrome/content/pages/activity-stream/lib/LinksCache.sys.mjs";
import {ActivityStreamLinks} from "chrome://userchrome/content/pages/activity-stream/lib/ActivityStreamLinks.sys.mjs";
import {Screenshots} from "chrome://userchrome/content/pages/activity-stream/lib/Screenshots.sys.mjs";

const HIGHLIGHTS_MAX_LENGTH = 9;
const HIGHLIGHTS_UPDATE_TIME = 15 * 60 * 1000; // 15 minutes
const MANY_EXTRA_LENGTH = HIGHLIGHTS_MAX_LENGTH * 5;
const SECTION_ID = "highlights";

class HighlightsFeed {
  constructor() {
    this.highlightsLastUpdated = 0;
    this.highlightsLength = 0;
    this.dedupe = new Dedupe(this._dedupeKey);
    this.linksCache = new LinksCache(ActivityStreamLinks,
      "getHighlights", (oldLink, newLink) => {
        // Migrate any pending images or images to the new link
        for (const property of ["__fetchingScreenshot", "image"]) {
          const oldValue = oldLink[property];
          if (oldValue) {
            newLink[property] = oldValue;
          }
        }
      }, (oldOptions, newOptions) => oldOptions.numItems < newOptions.numItems);
  }

  _dedupeKey(site) {
    return site && site.url;
  }

  init() {
    SectionsManager.onceInitialized(this.postInit.bind(this));
  }

  postInit() {
    SectionsManager.enableSection(SECTION_ID);
    this.fetchHighlights(true);
  }

  uninit() {
    this.stopped = true;
    SectionsManager.disableSection(SECTION_ID);
  }

  async fetchHighlights(broadcast = false) {
    // We broadcast when we want to force an update, so get fresh links
    if (broadcast) {
      this.linksCache.expire();
    }

    // We need TopSites to have been initialised for deduping
    if (!this.store.getState().TopSites.initialized) {
      await new Promise(resolve => {
        const unsubscribe = this.store.subscribe(() => {
          if (this.store.getState().TopSites.initialized) {
            unsubscribe();
            resolve();
          }
        });
      });
    }

    // Request more than the expected length to allow for items being removed by
    // deduping against Top Sites or multiple history from the same domain, etc.
    const limit = topSitesLimit(this.store.getState().Prefs.values.modernTopSitesRows);
    const manyPages = await this.linksCache.request({numItems: MANY_EXTRA_LENGTH + limit});
    if (this.stopped) {
      return;
    }

    // Remove adult highlights if we need to
    const checkedAdult = this.store.getState().Prefs.values.filterAdult ?
      filterAdult(manyPages) : manyPages;

    // Remove any Highlights that are in Top Sites already
    const [, deduped] = this.dedupe.group(this.store.getState().TopSites.rows, checkedAdult);

    // Keep all "bookmark"s and at most one (most recent) "history" per host
    const highlights = [];
    const hosts = new Set();
    for (const page of deduped) {
      const hostname = shortURL(page);
      // Skip this history page if we already something from the same host
      if (page.type === "history" && hosts.has(hostname)) {
        continue;
      }

      // If we already have the image for the card, use that immediately. Else
      // asynchronously fetch the image.
      if (!page.image) {
        this.fetchImage(page);
      }

      // We want the page, so update various fields for UI
      Object.assign(page, {
        hasImage: true, // We always have an image - fall back to a screenshot
        hostname,
        type: page.bookmarkGuid ? "bookmark" : page.type
      });

      // Add the "bookmark" or not-skipped "history"
      highlights.push(page);
      hosts.add(hostname);

      // Remove any internal properties
      delete page.__fetchingScreenshot;
      delete page.__updateCache;

      // Skip the rest if we have enough items
      if (highlights.length === HIGHLIGHTS_MAX_LENGTH) {
        break;
      }
    }

    SectionsManager.updateSection(SECTION_ID, {rows: highlights}, broadcast);
    this.highlightsLastUpdated = Date.now();
    this.highlightsLength = highlights.length;
  }

  /**
   * Fetch an image for a given highlight and update the card with it. If no
   * image is available then fallback to fetching a screenshot.
   */
  async fetchImage(page) {
    // Request a screenshot if we don't already have one pending
    const {preview_image_url: imageUrl, url} = page;
    Screenshots.maybeGetAndSetScreenshot(page, imageUrl || url, "image", image => {
      if (!this.stopped) {
        SectionsManager.updateSectionCard(SECTION_ID, url, {image}, true);
      }
    });
  }

  onAction(action) {
    switch (action.type) {
      case at.INIT:
        this.init();
        break;
      case at.NEW_TAB_LOAD:
        if (this.highlightsLength < HIGHLIGHTS_MAX_LENGTH) {
          // If we haven't filled the highlights grid yet, fetch again.
          this.fetchHighlights(true);
        } else if (Date.now() - this.highlightsLastUpdated >= HIGHLIGHTS_UPDATE_TIME) {
          // If the last time we refreshed the data is greater than 15 minutes, fetch again.
          this.fetchHighlights(false);
        }
        break;
      case at.MIGRATION_COMPLETED:
      case at.PLACES_HISTORY_CLEARED:
      case at.PLACES_LINKS_DELETED:
      case at.PLACES_LINK_BLOCKED:
      case at.PLACES_BOOKMARK_ADDED:
      case at.PLACES_BOOKMARK_REMOVED:
      case at.PLACES_BOOKMARK_CHANGED:
        this.fetchHighlights(true);
        break;
      case at.TOP_SITES_UPDATED:
        this.fetchHighlights(false);
        break;
      case at.UNINIT:
        this.uninit();
        break;
    }
  }
};

export {HighlightsFeed, HIGHLIGHTS_UPDATE_TIME, SECTION_ID};
