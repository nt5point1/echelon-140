/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

// Firefox 57 ContentSearch.jsm, using in-process page clients instead of
// message managers. Each page has one autocomplete widget and controller.
import {BrowserModules} from "chrome://userchrome/content/pages/activity-stream/lib/BrowserModules.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  BrowserUtils: "resource://gre/modules/BrowserUtils.sys.mjs",
  FormHistory: "resource://gre/modules/FormHistory.sys.mjs",
  PrivateBrowsingUtils: "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
});

const FORM_HISTORY_PARAM = "searchbar-history";
const MAX_LOCAL_SUGGESTIONS = 3;
const MAX_SUGGESTIONS = 6;

// Gecko 153 engines that Firefox 57 shipped as search plugins, mapped to the
// 57 plugin's icon. 57 showed these icons, so use them even when Gecko 153
// has its current icon for the engine.
const PLUGIN_ICONS_57 = [
  [id => id === "bing", "bing.ico"],
  [id => id === "ddg", "ddg.ico"],
  [id => id === "google", "google.ico"],
  [id => id === "ebay" || id.startsWith("ebay-"), "ebay.ico"],
  [id => id === "wikipedia" || id.startsWith("wikipedia-"), "wikipedia.ico"],
];

export const ContentSearch = {
  _clients: new Set(),
  _suggestionMap: new WeakMap(),
  _eventQueue: [],
  _processing: false,
  _currentSuggestion: null,

  register(client) {
    if (!this._clients.size) {
      Services.obs.addObserver(this, "browser-search-engine-modified");
    }
    this._clients.add(client);
  },

  unregister(client) {
    this._clients.delete(client);
    this._cancelSuggestions(client);
    this._suggestionMap.delete(client);
    if (!this._clients.size) {
      Services.obs.removeObserver(this, "browser-search-engine-modified");
    }
  },

  // Keep replies in request order even when retrieving icons or suggestions.
  receiveMessage(client, { type, data }) {
    if (type === "Search") {
      this._cancelSuggestions(client);
    }
    this._eventQueue.push({ client, type, data });
    this._processEventQueue();
  },

  observe(subject, topic, data) {
    this._eventQueue.push({ data });
    this._processEventQueue();
  },

  async _processEventQueue() {
    if (this._processing) {
      return;
    }
    this._processing = true;
    while (this._eventQueue.length) {
      const { client, type, data } = this._eventQueue.shift();
      if (type === "GetSuggestions") {
        this._currentSuggestion = client;
      }
      try {
        await BrowserModules.SearchService.init();
        if (type === "GetSuggestions" && !this._currentSuggestion) {
          continue;
        }
        if (!client) {
          await this._onObserve(data);
        } else if (this._clients.has(client) && client.browser) {
          await this["_onMessage" + type](client, data);
        }
      } catch (error) {
        console.error("ContentSearch:", error);
      } finally {
        this._currentSuggestion = null;
      }
    }
    this._processing = false;
  },

  _reply(client, type, data) {
    if (this._clients.has(client)) {
      client.reply({ type, data });
    }
  },

  _broadcast(type, data) {
    for (const client of this._clients) {
      this._reply(client, type, data);
    }
  },

  async _onObserve(data) {
    if (data === "engine-default") {
      this._broadcast("CurrentEngine", await this._currentEngineObj());
    } else if (data !== "engine-default-private") {
      this._broadcast("CurrentState", await this.currentStateObj());
    }
  },

  async _iconBuffer(engine) {
    const plugin = PLUGIN_ICONS_57.find(([matches]) => matches(engine.id));
    const url = plugin ?
      `chrome://userchrome/content/pages/activity-stream/search/${plugin[1]}` :
      await engine.getIconURL(16);
    if (!url) {
      return null;
    }
    try {
      return await (await fetch(url)).arrayBuffer();
    } catch (error) {
      console.error("ContentSearch: could not load icon for " + engine.name, error);
      return null;
    }
  },

  async _currentEngineObj() {
    const engine = await BrowserModules.SearchService.getDefault();
    this._l10n ??= new Localization(["browser/browser.ftl"]);
    const placeholder = await this._l10n.formatValue("urlbar-result-search-with", { engine: engine.name });
    return { name: engine.name, placeholder, iconBuffer: await this._iconBuffer(engine) };
  },

  async currentStateObj() {
    const currentEngine = await this._currentEngineObj();
    const visible = await BrowserModules.SearchService.getVisibleEngines();
    const engines = await Promise.all(visible.map(async engine => ({
      name: engine.name,
      iconBuffer: engine.name === currentEngine.name ? currentEngine.iconBuffer : await this._iconBuffer(engine),
      hidden: engine.hideOneOffButton,
    })));
    return { currentEngine, engines };
  },

  async _onMessageGetState(client) {
    this._reply(client, "State", await this.currentStateObj());
  },

  _onMessageGetStrings(client) {
    const bundle = Services.strings.createBundle("chrome://browser/locale/search.properties");
    // The 57 controller inserts the query as text into this span. Modern
    // translations use a format parameter instead of embedding markup.
    this._reply(client, "Strings", {
      searchHeader: bundle.GetStringFromName("searchHeader"),
      searchForSomethingWith: bundle.formatStringFromName("searchForSomethingWith2", [
        "<span class='contentSearchSearchWithHeaderSearchText'></span>",
      ]),
      searchWithHeader: bundle.GetStringFromName("searchWithHeader"),
      searchSettings: bundle.GetStringFromName("searchSettings"),
    });
  },

  _engine(name) {
    const engine = BrowserModules.SearchService.getEngineByName(name);
    if (!engine) {
      throw new Error("Unknown engine name: " + name);
    }
    return engine;
  },

  _onMessageSearch(client, data) {
    const browser = client.browser;
    const engine = this._engine(data.engineName);
    const submission = engine.getSubmission(data.searchString, "");
    const where = lazy.BrowserUtils.whereToOpenLink(data.originalEvent);
    const { userContextId } = browser.contentPrincipal.originAttributes;
    if (where === "current") {
      // The selected tab can change while a request waits in the queue.
      this._reply(client, "Blur");
      browser.loadURI(submission.uri, {
        postData: submission.postData,
        triggeringPrincipal: Services.scriptSecurityManager.createNullPrincipal({ userContextId }),
      });
    } else {
      browser.ownerDocument.defaultView.openTrustedLinkIn(submission.uri.spec, where, {
        postData: submission.postData,
        userContextId,
        inBackground: Services.prefs.getBoolPref("browser.tabs.loadInBackground"),
      });
    }
  },

  _onMessageSetCurrentEngine(client, name) {
    return BrowserModules.SearchService.setDefault(this._engine(name),
      BrowserModules.SearchService.CHANGE_REASON?.USER_SEARCHBAR ?? Ci.nsISearchService.CHANGE_REASON_USER_SEARCHBAR);
  },

  _onMessageManageEngines(client) {
    client.browser.ownerDocument.defaultView.openPreferences("paneSearch");
  },

  _onMessageSpeculativeConnect(client, name) {
    const browser = client.browser;
    this._engine(name).speculativeConnect({
      window: browser.contentWindow,
      originAttributes: browser.contentPrincipal.originAttributes,
    });
  },

  _cancelSuggestions(client) {
    let cancelled = false;
    if (this._currentSuggestion === client) {
      this._currentSuggestion = null;
      this._suggestionMap.get(client)?.controller.stop();
      cancelled = true;
    }
    for (let i = this._eventQueue.length - 1; i >= 0; --i) {
      const event = this._eventQueue[i];
      if (event.client === client && event.type === "GetSuggestions") {
        this._eventQueue.splice(i, 1);
        cancelled = true;
      }
    }
    if (cancelled) {
      this._reply(client, "SuggestionsCancelled");
    }
  },

  async _onMessageGetSuggestions(client, { engineName, searchString }) {
    const engine = this._engine(engineName);
    let state = this._suggestionMap.get(client);
    if (!state) {
      state = { controller: new BrowserModules.SearchSuggestionController() };
      this._suggestionMap.set(client, state);
    }
    const remote = BrowserModules.SearchSuggestionController.engineOffersSuggestions(engine);
    const inPrivateBrowsing = lazy.PrivateBrowsingUtils.isBrowserPrivate(client.browser);
    const { userContextId } = client.browser.contentPrincipal.originAttributes;
    const maxLocalResults = remote ? MAX_LOCAL_SUGGESTIONS : MAX_SUGGESTIONS;
    const maxRemoteResults = remote ? MAX_SUGGESTIONS : 0;
    let result;
    if (state.controller.fetch.length > 1) {
      // Firefox 140 and older.
      Object.assign(state.controller, { maxLocalResults, maxRemoteResults });
      result = await state.controller.fetch(searchString, inPrivateBrowsing, engine, userContextId);
    } else {
      result = await state.controller.fetch({
        searchString,
        engine,
        inPrivateBrowsing,
        userContextId,
        maxLocalResults,
        maxRemoteResults,
      });
    }
    if (!result || !this._currentSuggestion) {
      return;
    }
    state.previousFormHistoryResults = result.formHistoryResults;
    this._reply(client, "Suggestions", {
      engineName,
      searchString: result.term,
      formHistory: result.local.map(entry => entry.value),
      remote: result.remote.filter(entry => !entry.matchPrefix && !entry.tail).map(entry => entry.value),
    });
  },

  _onMessageAddFormHistoryEntry(client, value) {
    if (!value || value.length > BrowserModules.SearchSuggestionController.SEARCH_HISTORY_MAX_VALUE_LENGTH ||
        lazy.PrivateBrowsingUtils.isBrowserPrivate(client.browser)) {
      return;
    }
    return lazy.FormHistory.update({ op: "bump", fieldname: FORM_HISTORY_PARAM, value });
  },

  _onMessageRemoveFormHistoryEntry(client, value) {
    const results = this._suggestionMap.get(client)?.previousFormHistoryResults;
    const entry = results?.find(result => result.text === value);
    if (entry) {
      return lazy.FormHistory.update({ op: "remove", guid: entry.guid });
    }
  },
};
