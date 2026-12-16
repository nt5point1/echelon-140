/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Firefox 57's ActivityStreamProvider and ActivityStreamLinks from
// toolkit/modules/NewTabUtils.jsm. Gecko 153's NewTabUtils changed these
// queries, so Activity Stream 57 keeps its own copy. Blocked and pinned links
// remain shared with Gecko's NewTabUtils, as they were in 57.

import {NewTabUtils} from "resource://gre/modules/NewTabUtils.sys.mjs";
import {PlacesUtils} from "resource://gre/modules/PlacesUtils.sys.mjs";
import {singleVisitFrecency} from "chrome://userchrome/content/pages/activity-stream/lib/BrowserModules.sys.mjs";

// Some default query limit for Activity Stream requests
const ACTIVITY_STREAM_DEFAULT_LIMIT = 12;

// Some default seconds ago for Activity Stream recent requests
const ACTIVITY_STREAM_DEFAULT_RECENT = 5 * 24 * 60 * 60;

/**
 * Queries history to retrieve the most frecent sites. Emits events when the
 * history changes.
 */
export const ActivityStreamProvider = {
  /**
   * Shared adjustment for selecting potentially blocked links.
   */
  _adjustLimitForBlocked({ignoreBlocked, numItems}) {
    // Just use the usual number if blocked links won't be filtered out
    if (ignoreBlocked) {
      return numItems;
    }
    // Additionally select the number of blocked links in case they're removed
    return Object.keys(NewTabUtils.blockedLinks.links).length + numItems;
  },

  /**
   * Shared sub-SELECT to get the guid of a bookmark of the current url while
   * avoiding LEFT JOINs on moz_bookmarks. This avoids gettings tags. The guid
   * could be one of multiple possible guids. Assumes `moz_places h` is in FROM.
   */
  _commonBookmarkGuidSelect: `(
    SELECT guid
    FROM moz_bookmarks b
    WHERE fk = h.id
      AND type = :bookmarkType
      AND (
        SELECT id
        FROM moz_bookmarks p
        WHERE p.id = b.parent
          AND p.parent <> :tagsFolderId
      ) NOTNULL
    ) AS bookmarkGuid`,

  /**
   * Shared WHERE expression filtering out undesired pages, e.g., hidden,
   * unvisited, and non-http/s urls. Assumes moz_places is in FROM / JOIN.
   */
  _commonPlacesWhere: `
    AND hidden = 0
    AND last_visit_date > 0
    AND (SUBSTR(url, 1, 6) == "https:"
      OR SUBSTR(url, 1, 5) == "http:")
  `,

  /**
   * Shared parameters for getting correct bookmarks and LIMITed queries.
   */
  _getCommonParams(aOptions, aParams = {}) {
    return Object.assign({
      bookmarkType: PlacesUtils.bookmarks.TYPE_BOOKMARK,
      limit: this._adjustLimitForBlocked(aOptions),
      tagsFolderId: PlacesUtils.tagsFolderId
    }, aParams);
  },

  /**
   * Shared columns for Highlights related queries.
   */
  _highlightsColumns: ["bookmarkGuid", "description", "guid",
    "preview_image_url", "title", "url"],

  /**
   * Shared post-processing of Highlights links.
   */
  _processHighlights(aLinks, aOptions, aType) {
    // Filter out blocked if necessary
    if (!aOptions.ignoreBlocked) {
      aLinks = aLinks.filter(link => !NewTabUtils.blockedLinks.isBlocked(link));
    }

    // Limit the results to the requested number and set a type corresponding to
    // which query selected it
    return aLinks.slice(0, aOptions.numItems).map(item => Object.assign(item, {
      type: aType
    }));
  },

  /**
   * From an Array of links, if favicons are present, convert to data URIs
   *
   * @param {Array} aLinks
   *          an array containing objects with favicon data and mimeTypes
   *
   * @returns {Array} an array of links with favicons as data uri
   */
  _faviconBytesToDataURI(aLinks) {
    return aLinks.map(link => {
      if (link.favicon) {
        let encodedData = btoa(String.fromCharCode.apply(null, link.favicon));
        link.favicon = `data:${link.mimeType};base64,${encodedData}`;
      }
      delete link.mimeType;
      return link;
    });
  },

  /**
   * Get favicon data (and metadata) for a uri.
   *
   * @param aUri {nsIURI} Page to check for favicon data
   * @returns A promise of an object (possibly null) containing the data
   */
  async _getIconData(aUri) {
    // Gecko 153 treats zero as the browser's default favicon size, not
    // the largest available icon. Request the maximum unsigned short.
    const preferredWidth = 0xffff;
    const icon = await PlacesUtils.favicons.getFaviconForPage(aUri, preferredWidth);
    if (!icon) {
      return null;
    }
    const favicon = icon.rawData;
    return {favicon, faviconLength: favicon.length, faviconSize: icon.width, mimeType: icon.mimeType};
  },

  /**
   * Computes favicon data for each url in a set of links
   *
   * @param {Array} links
   *          an array containing objects without favicon data or mimeTypes yet
   *
   * @returns {Promise} Returns a promise with the array of links with the largest
   *                    favicon available (as a byte array), mimeType, byte array
   *                    length, and favicon size (width)
   */
  _addFavicons(aLinks) {
    // Each link in the array needs a favicon for it's page - so we fire off a
    // promise for each link to compute the favicon data and attach it back to
    // the original link object. We must wait until all favicons for the array
    // of links are computed before returning
    return Promise.all(aLinks.map(async link => {
      let iconData;
      try {
        const linkUri = Services.io.newURI(link.url);
        iconData = await this._getIconData(linkUri);

        // Switch the scheme to try again with the other
        if (!iconData) {
          const otherScheme = linkUri.scheme === "https" ? "http" : "https";
          iconData = await this._getIconData(linkUri.mutate().setScheme(otherScheme).finalize());
        }
      } catch (e) {
        // We just won't put icon data on the link
      }

      // Add the icon data to the link if we have any
      return Object.assign(link, iconData || {});
    }));
  },

  /**
   * Get most-recently-created visited bookmarks for Activity Stream.
   *
   * @param {Object} aOptions
   *   {num}  bookmarkSecondsAgo: Maximum age of added bookmark.
   *   {bool} ignoreBlocked: Do not filter out blocked links.
   *   {int}  numItems: Maximum number of items to return.
   */
  async getRecentBookmarks(aOptions) {
    const options = Object.assign({
      bookmarkSecondsAgo: ACTIVITY_STREAM_DEFAULT_RECENT,
      ignoreBlocked: false,
      numItems: ACTIVITY_STREAM_DEFAULT_LIMIT
    }, aOptions || {});

    const sqlQuery = `
      SELECT
        b.guid AS bookmarkGuid,
        description,
        h.guid,
        preview_image_url,
        b.title,
        url
      FROM moz_bookmarks b
      JOIN moz_bookmarks p
        ON p.id = b.parent
      JOIN moz_places h
        ON h.id = b.fk
      WHERE b.dateAdded >= :dateAddedThreshold
        AND b.title NOTNULL
        AND b.type = :bookmarkType
        AND p.parent <> :tagsFolderId
        ${this._commonPlacesWhere}
      ORDER BY b.dateAdded DESC
      LIMIT :limit
    `;

    return this._processHighlights(await this.executePlacesQuery(sqlQuery, {
      columns: this._highlightsColumns,
      params: this._getCommonParams(options, {
        dateAddedThreshold: (Date.now() - options.bookmarkSecondsAgo * 1000) * 1000
      })
    }), options, "bookmark");
  },

  /**
   * Get most-recently-visited history with metadata for Activity Stream.
   *
   * @param {Object} aOptions
   *   {bool} ignoreBlocked: Do not filter out blocked links.
   *   {int}  numItems: Maximum number of items to return.
   */
  async getRecentHistory(aOptions) {
    const options = Object.assign({
      ignoreBlocked: false,
      numItems: ACTIVITY_STREAM_DEFAULT_LIMIT,
    }, aOptions || {});

    const sqlQuery = `
      SELECT
        ${this._commonBookmarkGuidSelect},
        description,
        guid,
        preview_image_url,
        title,
        url
      FROM moz_places h
      WHERE description NOTNULL
        AND preview_image_url NOTNULL
        ${this._commonPlacesWhere}
      ORDER BY last_visit_date DESC
      LIMIT :limit
    `;

    return this._processHighlights(await this.executePlacesQuery(sqlQuery, {
      columns: this._highlightsColumns,
      params: this._getCommonParams(options)
    }), options, "history");
  },

  /*
   * Gets the top frecent sites for Activity Stream.
   *
   * @param {Object} aOptions
   *   {bool} ignoreBlocked: Do not filter out blocked links.
   *   {int}  numItems: Maximum number of items to return.
   *   {int}  topsiteFrecency: Minimum amount of frecency for a site. Required:
   *          57's default of 150 has no equivalent on Gecko 153's scale.
   *
   * @returns {Promise} Returns a promise with the array of links as payload.
   */
  async getTopFrecentSites(aOptions) {
    const options = Object.assign({
      ignoreBlocked: false,
      numItems: ACTIVITY_STREAM_DEFAULT_LIMIT
    }, aOptions || {});

    // Double the item count in case the host is deduped between with www or
    // not-www (i.e., 2 hosts) and an extra buffer for multiple pages per host.
    const origNumItems = options.numItems;
    options.numItems *= 2 * 10;

    // Keep this query fast with frecency-indexed lookups (even with excess
    // rows) and shift the more complex logic to post-processing afterwards
    const sqlQuery = `
      SELECT
        ${this._commonBookmarkGuidSelect},
        frecency,
        guid,
        last_visit_date / 1000 AS lastVisitDate,
        rev_host,
        title,
        url
      FROM moz_places h
      WHERE frecency >= :bookmarkThreshold
        AND (frecency >= :frecencyThreshold OR (foreign_count > 0 AND bookmarkGuid NOTNULL))
        ${this._commonPlacesWhere}
      ORDER BY frecency DESC
      LIMIT :limit
    `;

    let links = await this.executePlacesQuery(sqlQuery, {
      columns: [
        "bookmarkGuid",
        "frecency",
        "guid",
        "lastVisitDate",
        "title",
        "url"
      ],
      params: this._getCommonParams(options, {
        frecencyThreshold: options.topsiteFrecency,
        // 57 added a bookmark bonus to link visits (175 instead of 100).
        // This cleared the Top Sites cutoff through the second age bucket
        // (14 days, 70% weight). Modern Places doesn't rescore an earlier
        // link visit when the user subsequently bookmarks the page.
        bookmarkThreshold: singleVisitFrecency(14)
      })
    });

    // Determine if the other link is "better" (larger frecency, more recent,
    // lexicographically earlier url)
    function isOtherBetter(link, other) {
      return other.frecency > link.frecency ||
        (other.frecency === link.frecency && other.lastVisitDate > link.lastVisitDate ||
         other.lastVisitDate === link.lastVisitDate && other.url < link.url);
    }

    // Update a host Map with the better link
    function setBetterLink(map, link, hostMatcher, combiner = () => {}) {
      const host = hostMatcher(link.url)[1];
      if (map.has(host)) {
        const other = map.get(host);
        if (isOtherBetter(link, other)) {
          link = other;
        }
        combiner(link, other);
      }
      map.set(host, link);
    }

    // Clean up the returned links by removing blocked, deduping, etc.
    const exactHosts = new Map();
    for (const link of links) {
      if (!options.ignoreBlocked && NewTabUtils.blockedLinks.isBlocked(link)) {
        continue;
      }

      link.type = "history";

      // First we want to find the best link for an exact host
      setBetterLink(exactHosts, link, url => url.match(/:\/\/([^\/]+)/));
    }

    // Clean up exact hosts to dedupe as non-www hosts
    const hosts = new Map();
    for (const link of exactHosts.values()) {
      setBetterLink(hosts, link, url => url.match(/:\/\/(?:www\.)?([^\/]+)/),
        // Combine frecencies when deduping these links
        (targetLink, otherLink) => {
          targetLink.frecency = link.frecency + otherLink.frecency;
        });
    }

    // Pick out the top links using the same comparer as before
    links = [...hosts.values()].sort(isOtherBetter).slice(0, origNumItems);

    // Get the favicons as data URI for now (until we use the favicon protocol)
    return this._faviconBytesToDataURI(await this._addFavicons(links));
  },

  /**
   * Gets a specific bookmark given an id
   *
   * @param {String} aGuid
   *          A bookmark guid to use as a refrence to fetch the bookmark
   */
  async getBookmark(aGuid) {
    let bookmark = await PlacesUtils.bookmarks.fetch(aGuid);
    if (!bookmark) {
      return null;
    }
    let result = {};
    result.bookmarkGuid = bookmark.guid;
    result.bookmarkTitle = bookmark.title;
    result.lastModified = bookmark.lastModified.getTime();
    result.url = bookmark.url.href;
    return result;
  },

  /**
   * Executes arbitrary query against places database
   *
   * @param {String} aQuery
   *        SQL query to execute
   * @param {Object} [optional] aOptions
   *          aOptions.columns - an array of column names. if supplied the return
   *          items will consists of objects keyed on column names. Otherwise
   *          array of raw values is returned in the select order
   *          aOptions.param - an object of SQL binding parameters
   *
   * @returns {Promise} Returns a promise with the array of retrieved items
   */
  async executePlacesQuery(aQuery, aOptions = {}) {
    let {columns, params} = aOptions;
    let items = [];
    let queryError = null;
    let conn = await PlacesUtils.promiseDBConnection();
    await conn.executeCached(aQuery, params, (aRow, aCancel) => {
      try {
        let item = null;
        // if columns array is given construct an object
        if (columns && Array.isArray(columns)) {
          item = {};
          columns.forEach(column => {
            item[column] = aRow.getResultByName(column);
          });
        } else {
          // if no columns - make an array of raw values
          item = [];
          for (let i = 0; i < aRow.numEntries; i++) {
            item.push(aRow.getResultByIndex(i));
          }
        }
        items.push(item);
      } catch (e) {
        queryError = e;
        aCancel();
      }
    });
    if (queryError) {
      throw new Error(queryError);
    }
    return items;
  }
};

/**
 * A set of actions which influence what sites shown on the Activity Stream page
 */
export const ActivityStreamLinks = {
  /**
   * Block a url
   *
   * @param {Object} aLink
   *          The link which contains a URL to add to the block list
   */
  blockURL(aLink) {
    NewTabUtils.blockedLinks.block(aLink);
  },

  /**
   * Adds a bookmark and opens up the Bookmark Dialog to show feedback that
   * the bookmarking action has been successful
   *
   * @param {Object} aData
   *          aData.url The url to bookmark
   *          aData.title The title of the page to bookmark
   * @param {Window} aBrowserWindow
   *          The browser window that shows the dialog. Gecko 153 no longer has
   *          57's PlacesCommandHook.bookmarkPage(aBrowser, ..., url, title).
   *
   * @returns {Promise} Returns a promise set to an object representing the bookmark
   */
  addBookmark(aData, aBrowserWindow) {
    const {url, title} = aData;
    return aBrowserWindow.PlacesCommandHook.bookmarkLink(url, title);
  },

  /**
   * Removes a bookmark
   *
   * @param {String} aBookmarkGuid
   *          The bookmark guid associated with the bookmark to remove
   *
   * @returns {Promise} Returns a promise set to an object representing the
   *            removed bookmark
   */
  deleteBookmark(aBookmarkGuid) {
    return PlacesUtils.bookmarks.remove(aBookmarkGuid);
  },

  /**
   * Removes a history link and unpins the URL if previously pinned
   *
   * @param {String} aUrl
   *           The url to be removed from history
   *
   * @returns {Promise} Returns a promise set to true if link was removed
   */
  deleteHistoryEntry(aUrl) {
    const url = aUrl;
    NewTabUtils.pinnedLinks.unpin({url});
    return PlacesUtils.history.remove(url);
  },

  /**
   * Get the Highlights links to show on Activity Stream
   *
   * @param {Object} aOptions
   *   {bool} excludeBookmarks: Don't add bookmark items.
   *   {bool} excludeHistory: Don't add history items.
   *   {bool} withFavicons: Add favicon data: URIs, when possible.
   *   {int}  numItems: Maximum number of (bookmark or history) items to return.
   *
   * @return {Promise} Returns a promise with the array of links as the payload
   */
  async getHighlights(aOptions = {}) {
    aOptions.numItems = aOptions.numItems || ACTIVITY_STREAM_DEFAULT_LIMIT;
    const results = [];

    // First get bookmarks if we want them
    if (!aOptions.excludeBookmarks) {
      results.push(...await ActivityStreamProvider.getRecentBookmarks(aOptions));
    }

    // Add in history if we need more and want them
    if (aOptions.numItems - results.length > 0 && !aOptions.excludeHistory) {
      // Use the same numItems as bookmarks above in case we remove duplicates
      const history = await ActivityStreamProvider.getRecentHistory(aOptions);

      // Only include a url once in the result preferring the bookmark
      const bookmarkUrls = new Set(results.map(({url}) => url));
      for (const page of history) {
        if (!bookmarkUrls.has(page.url)) {
          results.push(page);

          // Stop adding pages once we reach the desired maximum
          if (results.length === aOptions.numItems) {
            break;
          }
        }
      }
    }

    if (aOptions.withFavicons) {
      return ActivityStreamProvider._faviconBytesToDataURI(
        await ActivityStreamProvider._addFavicons(results));
    }

    return results;
  },

  /**
   * Get the top sites to show on Activity Stream
   *
   * @return {Promise} Returns a promise with the array of links as the payload
   */
  async getTopSites(aOptions = {}) {
    return ActivityStreamProvider.getTopFrecentSites(aOptions);
  }
};
