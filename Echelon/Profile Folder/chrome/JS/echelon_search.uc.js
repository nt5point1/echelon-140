// ==UserScript==
// @name			Echelon :: Search
// @description 	Restore old icons for search engines, and a class for a focused searchbox.
// @author			aubymori
// @include			main
// ==/UserScript==

// Newer versions dropped Services.search for a module of its own.
const SearchService = Services.search
	?? ChromeUtils.importESModule("moz-src:///toolkit/components/search/SearchService.sys.mjs").SearchService;

class EchelonSearchManager
{

	/* Replacement icons for FF14 with old logo and earlier */
	static REPLACEMENTS = {
		"google": "chrome://echelon/content/firefox-4/search/google.png",
		"bing": "chrome://echelon/content/firefox-4/search/bing.png",
		"ebay": "chrome://echelon/content/firefox-4/search/ebay.png",

		/* For older versions of Firefox */
		"google@search.mozilla.orgdefault": "chrome://echelon/content/firefox-4/search/google.png",
		"bing@search.mozilla.orgdefault": "chrome://echelon/content/firefox-4/search/bing.png",
		"ebay@search.mozilla.orgdefault": "chrome://echelon/content/firefox-4/search/ebay.png",
	};

	/* Replacement icons for FF14 with new logo and later */
	static REPLACEMENTS_NEW = {
		"google": "chrome://echelon/content/firefox-28/search/google.ico",
		"bing": "chrome://echelon/content/firefox-28/search/bing.ico",
		"ebay": "chrome://echelon/content/firefox-28/search/ebay.ico",

		/* For older versions of Firefox */
		"google@search.mozilla.orgdefault": "chrome://echelon/content/firefox-28/search/google.ico",
		"bing@search.mozilla.orgdefault": "chrome://echelon/content/firefox-28/search/bing.ico",
		"ebay@search.mozilla.orgdefault": "chrome://echelon/content/firefox-28/search/ebay.ico",
	};

	static revision = 0;

	static async updateSearchBox()
	{
		const revision = ++this.revision;
		const searchbar = document.getElementById("searchbar");
		const textbox = searchbar?.querySelector(".searchbar-textbox");
		if (!textbox)
			return;

		const icon = searchbar.querySelector(".searchbar-search-icon");
		const style = PrefUtils.tryGetIntPref("Echelon.Appearance.Style");
		if (style >= ECHELON_LAYOUT_AUSTRALIS_LATE)
		{
			icon.removeAttribute("src");
			const [message] = await document.l10n.formatMessages([{ id: "searchbar-input" }]);
			if (revision == this.revision)
				textbox.placeholder = message.attributes.find(attr => attr.name == "placeholder").value;
			return;
		}

		await SearchService.init();
		if (revision != this.revision || !textbox.isConnected)
			return;
		const engine = searchbar.currentEngine;
		const newLogo = PrefUtils.tryGetBoolPref("Echelon.Appearance.NewLogo");
		const replacements = style == ECHELON_LAYOUT_AUSTRALIS || (style == ECHELON_LAYOUT_FF14 && newLogo)
			? this.REPLACEMENTS_NEW : this.REPLACEMENTS;
		const src = replacements[engine.id] ?? (engine.getIconURL ? await engine.getIconURL() : engine.iconURI?.spec);
		if (revision != this.revision)
			return;
		// Otherwise Firefox's own translation can overwrite the engine name.
		textbox.removeAttribute("data-l10n-id");
		textbox.placeholder = engine.name;
		if (src)
			icon.setAttribute("src", src);
		else
			icon.removeAttribute("src");
	}

	static onFocusSearchbar(event)
	{
		if (event.target.classList.contains("searchbar-textbox"))
		{
			event.target.parentNode.classList.add("focus");
		}	
	}

	static onUnfocusSearchbar(event)
	{
		if (event.target.classList.contains("searchbar-textbox"))
		{
			event.target.parentNode.classList.remove("focus");
		}	
	}

	/*
	 * Firefox only adds the splitter that resizes the search bar when it is right
	 * next to the address bar. Echelon has the reload button in between.
	 */
	static patchSplitter()
	{
		const updateSplitter = window.UpdateUrlbarSearchSplitterState;

		// Without a saved width, the first drag would start at the default width
		// rather than the one the search bar has been stretched to.
		const startAtCurrentWidth = () => {
			document.getElementById("urlbar-search-splitter")?.addEventListener("mousedown", () => {
				const searchbar = document.getElementById("search-container");
				if (!searchbar.hasAttribute("width"))
				{
					const width = Math.round(searchbar.getBoundingClientRect().width);
					searchbar.setAttribute("width", width);
					searchbar.style.width = width + "px";
					searchbar.getBoundingClientRect(); // apply it before the splitter reads it
				}
			}, true);
		};

		window.UpdateUrlbarSearchSplitterState = () => {
			const urlbar = document.getElementById("urlbar-container");
			const searchbar = document.getElementById("search-container");
			const reload = document.getElementById("stop-reload-button");

			document.getElementById("urlbar-search-splitter")?.remove();
			if (document.documentElement.hasAttribute("customizing")
			|| !searchbar || !reload
			|| urlbar.nextElementSibling != reload
			|| reload.nextElementSibling != searchbar)
			{
				updateSplitter();
				startAtCurrentWidth();
				return;
			}

			const splitter = document.createXULElement("splitter");
			splitter.id = "urlbar-search-splitter";
			splitter.setAttribute("resizebefore", "none");
			splitter.setAttribute("resizeafter", "sibling");
			splitter.setAttribute("skipintoolbarset", "true");
			splitter.setAttribute("overflows", "false");
			splitter.className = "chromeclass-toolbar-additional";
			searchbar.before(splitter);
			startAtCurrentWidth();
		};
	}

	static init()
	{
		this.patchSplitter();
		const refresh = this.updateSearchBox.bind(this);
		PrefUtils.observe(window, "Echelon.Appearance.Style", refresh);
		PrefUtils.observe(window, "Echelon.Appearance.NewLogo", refresh);
		const listener = {
			onWidgetAfterDOMChange(node) {
				if (node.ownerDocument != document)
					return;
				if (node.id == "search-container")
					refresh();
				if (["search-container", "stop-reload-button", "urlbar-container"].includes(node.id))
					window.UpdateUrlbarSearchSplitterState();
			},
		};
		CustomizableUI.addListener(listener);
		window.addEventListener("unload", () => CustomizableUI.removeListener(listener), { once: true });
		document.addEventListener("focusin", this.onFocusSearchbar);
		document.addEventListener("focusout", this.onUnfocusSearchbar);

		const onEngineChange = (subject, topic, data) => {
			if (data == "engine-default" || data == "engine-default-private")
				refresh();
		};
		Services.obs.addObserver(onEngineChange, "browser-search-engine-modified");
		window.addEventListener("unload", () => Services.obs.removeObserver(onEngineChange, "browser-search-engine-modified"), { once: true });
		window.delayedStartupPromise.then(refresh);
	}
}

EchelonSearchManager.init();