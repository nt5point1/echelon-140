/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import {actionCreators as ac, actionTypes as at} from "chrome://userchrome/content/pages/activity-stream/common/Actions.sys.mjs";
import {TippyTopProvider} from "chrome://userchrome/content/pages/activity-stream/lib/TippyTopProvider.sys.mjs";
import {insertPinned, topSitesLimit} from "chrome://userchrome/content/pages/activity-stream/common/Reducers.sys.mjs";
import {Dedupe} from "chrome://userchrome/content/pages/activity-stream/common/Dedupe.sys.mjs";
import {shortURL} from "chrome://userchrome/content/pages/activity-stream/lib/ShortURL.sys.mjs";

import {filterAdult} from "chrome://userchrome/content/pages/activity-stream/lib/FilterAdult.sys.mjs";
import {LinksCache} from "chrome://userchrome/content/pages/activity-stream/lib/LinksCache.sys.mjs";
import {NewTabUtils} from "resource://gre/modules/NewTabUtils.sys.mjs";
import {ActivityStreamLinks, ActivityStreamProvider} from "chrome://userchrome/content/pages/activity-stream/lib/ActivityStreamLinks.sys.mjs";
import {PlacesUtils} from "resource://gre/modules/PlacesUtils.sys.mjs";
import {singleVisitFrecency} from "chrome://userchrome/content/pages/activity-stream/lib/BrowserModules.sys.mjs";
import {Screenshots} from "chrome://userchrome/content/pages/activity-stream/lib/Screenshots.sys.mjs";

const UPDATE_TIME = 15 * 60 * 1000; // 15 minutes
const DEFAULT_SITES_PREF = "default.sites";
const DEFAULT_TOP_SITES = [];
const MIN_FAVICON_SIZE = 96;

class TopSitesFeed {
  constructor() {
    this.lastUpdated = 0;
    this._tippyTopProvider = new TippyTopProvider();
    this.dedupe = new Dedupe(this._dedupeKey);
    this.frecentCache = new LinksCache(ActivityStreamLinks,
      "getTopSites", this.getLinkMigrator(), (oldOptions, newOptions) =>
        // Refresh if no old options or requesting more items
        !(oldOptions.numItems >= newOptions.numItems));
    this.pinnedCache = new LinksCache(NewTabUtils.pinnedLinks,
      "links", this.getLinkMigrator(["favicon", "faviconSize"]));
  }
  _dedupeKey(site) {
    return site && site.hostname;
  }
  refreshDefaults(sites) {
    // Clear out the array of any previous defaults
    DEFAULT_TOP_SITES.length = 0;

    // Add default sites if any based on the pref
    if (sites) {
      for (const url of sites.split(",")) {
        const site = {
          isDefault: true,
          url
        };
        site.hostname = shortURL(site);
        DEFAULT_TOP_SITES.push(site);
      }
    }
  }

  /**
   * Make a cached link data migrator by copying over screenshots and others.
   *
   * @param others {array} Optional extra properties to copy
   */
  getLinkMigrator(others = []) {
    const properties = ["__fetchingScreenshot", "screenshot", ...others];
    return (oldLink, newLink) => {
      for (const property of properties) {
        const oldValue = oldLink[property];
        if (oldValue) {
          newLink[property] = oldValue;
        }
      }
    };
  }
  async getLinksWithDefaults(numItems) {
    const frecent = (await this.frecentCache.request({
      numItems,
      // Firefox 57 used 100 + 1 to exclude single, non-typed visits.
      // Gecko 153 scores include the visit date and change every day.
      topsiteFrecency: singleVisitFrecency(0) + 1
    })).map(link => Object.assign({}, link, {hostname: shortURL(link)}));

    // Remove any defaults that have been blocked
    const notBlockedDefaultSites = DEFAULT_TOP_SITES.filter(link =>
      !NewTabUtils.blockedLinks.isBlocked({url: link.url}));

    // Get pinned links augmented with desired properties
    const plainPinned = await this.pinnedCache.request();
    const pinned = await Promise.all(plainPinned.map(async link => {
      if (!link) {
        return link;
      }

      // Copy all properties from a frecent link and add more
      const finder = other => other.url === link.url;
      const copy = Object.assign({}, frecent.find(finder) || {}, link, {
        hostname: shortURL(link),
        isDefault: !!notBlockedDefaultSites.find(finder)
      });

      // Add in favicons if we don't already have it
      if (!copy.favicon) {
        try {
          ActivityStreamProvider._faviconBytesToDataURI(await
            ActivityStreamProvider._addFavicons([copy]));
          copy.__updateCache("favicon");
          copy.__updateCache("faviconSize");
        } catch (e) {
          // Some issue with favicon, so just continue without one
        }
      }

      return copy;
    }));

    // Remove any duplicates from frecent and default sites
    const [, dedupedFrecent, dedupedDefaults] = this.dedupe.group(
      pinned, frecent, notBlockedDefaultSites);
    const dedupedUnpinned = [...dedupedFrecent, ...dedupedDefaults];

    // Remove adult sites if we need to
    const checkedAdult = this.store.getState().Prefs.values.filterAdult ?
      filterAdult(dedupedUnpinned) : dedupedUnpinned;

    // Hidden pins stay saved, but must not leave holes past the last visible
    // site. The 57 grid uses the array length to count trailing placeholders.
    if (pinned.length > numItems) {
      pinned.length = numItems;
    }

    // Insert the original pinned sites into the deduped frecent and defaults
    const withPinned = insertPinned(checkedAdult, pinned).slice(0, numItems);

    // Now, get a tippy top icon, a rich icon, or screenshot for every item
    for (const link of withPinned) {
      if (link) {
        this._fetchIcon(link);

        // Remove any internal properties
        delete link.__fetchingScreenshot;
        delete link.__updateCache;
      }
    }

    return withPinned;
  }

  /**
   * Refresh the top sites data for content
   *
   * @param target Optional port/channel to receive the update. If not provided,
   *               the update will be broadcasted.
   */
  async refresh(target = null) {
    if (!this._tippyTopProvider.initialized) {
      await this._tippyTopProvider.init();
    }

    // Cache every selectable row, as 57 does for Show More.
    const {modernTopSitesRows} = this.store.getState().Prefs.values;
    const links = await this.getLinksWithDefaults(topSitesLimit(modernTopSitesRows));
    if (modernTopSitesRows !== this.store.getState().Prefs.values.modernTopSitesRows) {
      return;
    }
    const newAction = {type: at.TOP_SITES_UPDATED, data: links};
    if (target) {
      // Send an update to content so the preloaded tab can get the updated content
      this.store.dispatch(ac.SendToContent(newAction, target));
    } else {
      // Broadcast an update to all open content pages
      this.store.dispatch(ac.BroadcastToContent(newAction));
    }
    this.lastUpdated = Date.now();
  }

  /**
   * Get an image for the link preferring tippy top, rich favicon, screenshots.
   */
  async _fetchIcon(link) {
    // Check for tippy top icon or a rich icon.
    this._tippyTopProvider.processSite(link);
    if (!link.tippyTopIcon &&
        (!link.favicon || link.faviconSize < MIN_FAVICON_SIZE) &&
        !link.screenshot) {
      const {url} = link;
      Screenshots.maybeGetAndSetScreenshot(link, url, "screenshot", screenshot => {
        this.store.dispatch(ac.BroadcastToContent({
          data: {screenshot, url},
          type: at.SCREENSHOT_UPDATED
        }));
      });
    }
  }

  /**
   * Inform others that top sites data has been updated due to pinned changes.
   */
  _broadcastPinnedSitesUpdated() {
    // Pinned data changed, so make sure we get latest
    this.pinnedCache.expire();

    // Refresh to update pinned sites with screenshots, trigger deduping, etc.
    this.refresh();
  }

  /**
   * Pin a site at a specific position saving only the desired keys.
   */
  _pinSiteAt({label, url}, index) {
    const toPin = {url};
    if (label) {
      toPin.label = label;
    }
    NewTabUtils.pinnedLinks.pin(toPin, index);
  }

  /**
   * Handle a pin action of a site to a position.
   */
  pin(action) {
    const {site, index} = action.data;
    this._pinSiteAt(site, index);
    this._broadcastPinnedSitesUpdated();
  }

  /**
   * Handle an unpin action of a site.
   */
  unpin(action) {
    const {site} = action.data;
    NewTabUtils.pinnedLinks.unpin(site);
    this._broadcastPinnedSitesUpdated();
  }

  /**
   * Insert a site to pin at a position shifting over any other pinned sites.
   */
  _insertPin(site, index) {
    // For existing sites, recursively push it and others to the next positions
    let pinned = NewTabUtils.pinnedLinks.links;
    if (pinned.length > index && pinned[index]) {
      this._insertPin(pinned[index], index + 1);
    }
    this._pinSiteAt(site, index);
  }

  /**
   * Handle an add action of a site.
   */
  add(action) {
    // Adding a top site pins it in the first slot, pushing over any link already
    // pinned in the slot.
    this._insertPin(action.data.site, 0);
    this._broadcastPinnedSitesUpdated();
  }

  async onAction(action) {
    switch (action.type) {
      case at.INIT:
        this.refresh();
        break;
      case at.NEW_TAB_LOAD:
        if (
          // When a new tab is opened, if the last time we refreshed the data
          // is greater than 15 minutes, refresh the data.
          (Date.now() - this.lastUpdated >= UPDATE_TIME)
        ) {
          this.refresh(action.meta.fromTarget);
        }
        break;
      // All these actions mean we need new top sites
      case at.MIGRATION_COMPLETED:
      case at.PLACES_HISTORY_CLEARED:
      case at.PLACES_LINK_BLOCKED:
      case at.PLACES_LINKS_DELETED:
        this.frecentCache.expire();
        this.pinnedCache.expire();
        this.refresh();
        break;
      case at.PREF_CHANGED:
        if (action.data.name === DEFAULT_SITES_PREF) {
          this.refreshDefaults(action.data.value);
        } else if (action.data.name === "modernTopSitesRows") {
          this.refresh();
        }
        break;
      case at.PREFS_INITIAL_VALUES:
        this.refreshDefaults(action.data[DEFAULT_SITES_PREF]);
        break;
      case at.TOP_SITES_PIN:
        this.pin(action);
        break;
      case at.TOP_SITES_UNPIN:
        this.unpin(action);
        break;
      case at.TOP_SITES_ADD:
        this.add(action);
        break;
    }
  }
};

export {TopSitesFeed, UPDATE_TIME, DEFAULT_TOP_SITES};
