// ==UserScript==
// @name			Echelon :: Layout
// @description 	Manages Echelon custom layout stuff.
// @author			ephemeralViolette
// @include			main
// ==/UserScript==

let g_echelonLayoutManager;
	
{
	const { ToolbarLayoutManager } = ChromeUtils.importESModule("chrome://modules/content/ToolbarLayoutManager.sys.mjs");

	class LayoutManager
	{
		urlbarEl = null;
		lang = Services.locale.requestedLocale;
		
		async init()
		{
			let toolboxRoot = await waitForElement("#navigator-toolbox");
			toolboxRoot.addEventListener("customizationchange", this);
			toolboxRoot.addEventListener("aftercustomization", this);
			toolboxRoot.addEventListener("customizationstarting", this);
			this.getFogPositionalValues();
			this.initURLBarWidth();
			// CSS can't detect this: Nocturne reports Windows 8 to -moz-platform on Windows 10 and up.
			document.documentElement.toggleAttribute("echelon-windows-10",
				Services.vc.compare(Services.sysinfo.getProperty("version"), "10.0") >= 0);

			this.refreshToolboxLayout();
			PrefUtils.observe(window, "Echelon.Appearance.SmallIcons", this.refreshToolboxLayout.bind(this));
			PrefUtils.observe(window, "Echelon.Appearance.Style", this.refreshToolboxLayout.bind(this));
			this.hookTabArrowScrollbox();

			this.titlebarElem = document.getElementById("titlebar");

			// add back titlebar element if removed
			if (!this.titlebarElem)
			{
				this.titlebarElem = document.createXULElement("vbox");
				this.titlebarElem.id = "titlebar";
	
				toolboxRoot.insertBefore(this.titlebarElem, toolboxRoot.firstChild);
				this.titlebarElem.appendChild(document.querySelector("#toolbar-menubar"));
				this.titlebarElem.appendChild(document.querySelector("#TabsToolbar"));
			}
			
			this.titlebarContent =
				this.titlebarElem.querySelector("#titlebar-content") ||
				document.querySelector("#TabsToolbar #titlebar-content");

			if (this.titlebarContent) {
				this.titlebarElem.insertBefore(
					this.titlebarContent,
					this.titlebarElem.firstChild
				);
			} else {
				this.titlebarContent = document.createXULElement("hbox");
				this.titlebarContent.id = "titlebar-content";
				this.titlebarElem.insertBefore(
					this.titlebarContent,
					this.titlebarElem.firstChild
				);
			}

			let tabsBox = await waitForElement("#tabbrowser-tabs");
			tabsBox.addEventListener("TabSelect", this.onTabSwitch.bind(this));

			this.initTabsOnTop();
		}
		
		initTabsOnTop()
		{
			const update = this._applyTabsOnTopFromPrefs.bind(this);
			update();
			PrefUtils.observe(window, "Echelon.Appearance.TabsOnTop", update);
			PrefUtils.observe(window, "Echelon.Appearance.Style", update);
		}
		
		toggleTabsOnTop()
		{
			if (PrefUtils.tryGetIntPref("Echelon.Appearance.Style") < ECHELON_LAYOUT_AUSTRALIS)
			{
				const pref = "Echelon.Appearance.TabsOnTop";
				PrefUtils.trySetBoolPref(pref, !PrefUtils.tryGetBoolPref(pref, true));
			}
		}
		
		_applyTabsOnTopFromPrefs()
		{
			const saved = PrefUtils.tryGetBoolPref("Echelon.Appearance.TabsOnTop", true);
			const onTop = saved || PrefUtils.tryGetIntPref("Echelon.Appearance.Style") >= ECHELON_LAYOUT_AUSTRALIS;
			const tabs = document.getElementById("TabsToolbar");

			if (onTop)
			{
				if (tabs.parentNode != this.titlebarElem)
				{
					this.titlebarElem.appendChild(tabs);
				}
				document.documentElement.setAttribute("tabs-on-top", "true");
			}
			else
			{
				const bookmarks = document.getElementById("PersonalToolbar");
				if (bookmarks.nextElementSibling != tabs)
				{
					bookmarks.insertAdjacentElement("afterend", tabs);
				}
				document.documentElement.removeAttribute("tabs-on-top");
			}

			if (g_echelonFirefoxButton)
			{
				g_echelonFirefoxButton.onUpdateTabsOnTop(saved);
			}

			let menuitem = document.getElementById("toolbar-context-echelonTabsOnTop");
			if (menuitem)
			{
				if (saved)
				{
					menuitem.setAttribute("checked", "true");
				}
				else
				{
					menuitem.removeAttribute("checked");
				}
			}
		}
		
		refreshToolboxLayout()
		{
			// Update reload button
			let reloadButtonEl;
			if (reloadButtonEl = document.querySelector("#stop-reload-button"))
			{
				// We need to figure out what the previous element is as well:
				let previousEl = null;
				
				if (reloadButtonEl.parentNode?.nodeName == "toolbarpaletteitem")
				{
					// Customise mode is active, so we need to hack around to resolve
					// the non-wrapped previous element.
					previousEl = reloadButtonEl.parentNode.previousSibling?.children[0];
				}
				else
				{
					previousEl = reloadButtonEl.previousSibling;
				}
				
				if (previousEl?.id == "urlbar-container")
				{
					previousEl.classList.add("unified-refresh-button");
					reloadButtonEl.classList.add("unified");
					Array.from(reloadButtonEl.children).forEach(elm => elm.classList.add("unified"));
					
					this.urlbarEl = previousEl;
				}
				else
				{
					// Previous element is not guaranteed to exist.
					this.urlbarEl?.classList.remove("unified-refresh-button");
					
					reloadButtonEl.classList.remove("unified");
					Array.from(reloadButtonEl.children).forEach(elm => elm.classList.remove("unified"));
				}
			}

			// Since Mozilla is a bunch of idiots.
			let spacer = document.getElementById("vertical-spacer");
			if (spacer) spacer.remove();

			// Update back/forward button
			let backButtonel = document.querySelector("#back-button");
			let forwardButtonEl;
			if (forwardButtonEl = document.querySelector("#forward-button"))
			{
				// We need to figure out what the previous element is as well:
				let nextEl = null;
				
				if (forwardButtonEl.parentNode?.nodeName == "toolbarpaletteitem")
				{
					// Customise mode is active, so we need to hack around to resolve
					// the non-wrapped previous element.
					nextEl = forwardButtonEl.parentNode.nextSibling?.children[0];
				}
				else
				{
					nextEl = forwardButtonEl.nextSibling;
				}
				
				// Firefox 10 to 28 only joined the forward button to the address bar with large icons.
				const style = PrefUtils.tryGetIntPref("Echelon.Appearance.Style");
				const separate = PrefUtils.tryGetBoolPref("Echelon.Appearance.SmallIcons") &&
					style >= ECHELON_LAYOUT_FF10 && style < ECHELON_LAYOUT_AUSTRALIS;

				if (nextEl?.id == "urlbar-container" && !separate)
				{
					nextEl.classList.add("unified-forward-button");

					backButtonel.classList.add("unified-with-urlbar");
					forwardButtonEl.classList.add("unified-with-urlbar");
					Array.from(forwardButtonEl.children).forEach(elm => elm.classList.add("unified"));
					
					this.urlbarEl = nextEl;
				}
				else
				{
					// Previous element is not guaranteed to exist.
					this.urlbarEl?.classList.remove("unified-forward-button");
					
					backButtonel.classList.remove("unified-with-urlbar");
					forwardButtonEl.classList.remove("unified-with-urlbar");
					Array.from(forwardButtonEl.children).forEach(elm => elm.classList.remove("unified"));
				}
			}
		}
		
		handleEvent(event)
		{
			switch (event.type)
			{
				// "Restore Defaults" is only available in customize mode.
				case "customizationstarting":
					ToolbarLayoutManager.updateDefaults(window);
					break;
				case "aftercustomization":
				case "customizationchange":
					this.refreshToolboxLayout();
					break;
			}
		}

		onCustomizePopupShowing()
		{
			if (this.lang != Services.locale.requestedLocale)
			{
				this.lang = Services.locale.requestedLocale;
				strings = Services.strings.createBundle("chrome://echelon/locale/properties/menus.properties");
				let tabsOnTopItem = document.getElementById("toolbar-context-echelonTabsOnTop");
				if (tabsOnTopItem)
				{
					tabsOnTopItem.label = strings.GetStringFromName("tabs_on_top_label");
					tabsOnTopItem.accessKey = strings.GetStringFromName("tabs_on_top_accesskey");
				}
			}
		}

		onTabSwitch()
		{
			// This attribute is added in order to check in CSS if the tab is
			// currently being switched. This is done in order to disable or
			// enable certain animations.
			document.documentElement.setAttribute("echelon-tabchanging", "true");
			setTimeout(() => document.documentElement.removeAttribute("echelon-tabchanging"), 50);
		}

		/**
		 * We need this hack for Australis automatic tab scrolling (opening new tab, ctrl+num)
		 * to work correctly. Otherwise, it will be offset a few pixels into the tab.
		 * 
		 * This does not negatively affect any other theme, since it just uses a more accurate
		 * element for positioning instead of the clipped parent element.
		 */
		async hookTabArrowScrollbox()
		{
			async function scrollIntoView_hook()
			{
				return this.querySelector(".tab-background").scrollIntoView();
			}

			let arrowScrollbox = await waitForElement("#tabbrowser-arrowscrollbox");
			let ensureElementIsVisible_orig = arrowScrollbox.ensureElementIsVisible;

			/*
			 * Overriding this method of the arrow scrollbox is basically done
			 * to avoid having to register something like a mutation observer.
			 * 
			 * We can just record the arguments of this and install the main
			 * hook painlessly.
			 */
			arrowScrollbox.ensureElementIsVisible = function(element, aInstant) {
				element.scrollIntoView = scrollIntoView_hook;
				ensureElementIsVisible_orig.apply(arrowScrollbox, arguments);
			};
		}

		/**
		 * Appends a XUL element inside of the URLBar Container.
		 * 
		 * Starting from I believe 133, the URLBar got changed from an
		 * XUL element to an HTML element:
		 * https://github.com/mozilla/gecko-dev/commit/22d599d1607cf798100f87e1b25e3e4f7e247f87
		 * 
		 * This causes the width of it to be fucked. The fucker knew about
		 * this too and added extra code to manually add in the width. This
		 * wouldn't be a problem until it was time in adding the Firefox 10
		 * style and the unified URLBar.
		 * 
		 * The idea is to add a XUL element inside of the URLBar container
		 * With similar unified styling as the actual URLBar and get the width
		 * of the element and set it to the real URLBar element.
		 */
		async initURLBarWidth()
		{
			let urlbar = await waitForElement("#urlbar");
			let toolbar = urlbar.closest("toolbar");

			if (toolbar) {
				let urlbarContainer = urlbar.parentElement;

				// Check if URLBar isn't a XUL element
				if (urlbar.nodeName != "hbox") {
					this.echelonURLBarElem = document.createXULElement("hbox");
					this.echelonURLBarElem.id = "echelon-urlbar-positioning";
					this.echelonURLBarElem.setAttribute("flex", "1");

					urlbarContainer.insertBefore(this.echelonURLBarElem, urlbarContainer.lastChild);

					let echelonURLBarObserver = new ResizeObserver(([entry]) => {
						urlbar.style.setProperty(
							"--urlbar-echelon-width",
							(entry.borderBoxSize[0].inlineSize) + "px"
						);
					});

					// Observer the sizing of the custom element.
					echelonURLBarObserver.observe(this.echelonURLBarElem);

					// add attribute for styling purposes
					if (this.echelonURLBarElem) {
						urlbar.setAttribute("echelon-modified", "true");
						urlbar.querySelector(".urlbar-background").setAttribute("echelon-modified", "true");
					}
				}
			}
		}

		/**
		 * For some whatever reason on a version of Firefox after 115, z-index is bugged and
		 * cannot fix the overlaying of the Tabs Toolbar and Navigation Toolbar how it originally did
		 * in Firefox 29, causing the Tabs to have a 2px bottom border, and having the fog effect
		 * show above the Navigation Toolbar, too hard to explain honestly
		 */
		async getFogPositionalValues()
		{
			let titlebarElem = await waitForElement("#titlebar");
			let tabsToolbar = await waitForElement("#TabsToolbar");
			let navigatorToolbox = await waitForElement("#navigator-toolbox");

			let fogObserver = new ResizeObserver(([entry]) => {
				console.log(entry);
				navigatorToolbox.style.setProperty(
					"--fog-position",
					Math.round(entry.contentRect.bottom - (tabsToolbar.getBoundingClientRect().height / 2)) + "px"
				);
			});

			fogObserver.observe(titlebarElem);
		}
	}
	
	g_echelonLayoutManager = new LayoutManager;
	g_echelonLayoutManager.init();

	let strings = Services.strings.createBundle("chrome://echelon/locale/properties/menus.properties");
	
	waitForElement("#toolbar-context-menu").then((prefsItem) => {
		let echelonTabsOnTopItem = window.MozXULElement.parseXULToFragment(`
			<menuitem id="toolbar-context-echelonTabsOnTop"
						autocheck="false"
						type="checkbox"
						label="${strings.GetStringFromName("tabs_on_top_label")}" 
						accesskey="${strings.GetStringFromName("tabs_on_top_accesskey")}"/>
			<menuseparator xmlns="http://www.mozilla.org/keymaster/gatekeeper/there.is.only.xul" id="tabsOnTopMenuSeparator"/>
		`);

		waitForElement("#toolbar-context-echelonOptions").then(e => {
			prefsItem.insertBefore(echelonTabsOnTopItem, e);
			let contextMenuItem = document.getElementById("toolbar-context-echelonTabsOnTop");
			contextMenuItem.addEventListener("command", () => g_echelonLayoutManager.toggleTabsOnTop());
			if (PrefUtils.tryGetBoolPref("Echelon.Appearance.TabsOnTop", true))
			{
				contextMenuItem.setAttribute("checked", "true");
			}
			prefsItem.addEventListener("popupshowing", g_echelonLayoutManager.onCustomizePopupShowing);
		});
	});

	waitForElement("#titlebar").then(e => {
		waitForElement("#titlebar-content").then(e => {
			let echelonTitlebarButtonBox = window.MozXULElement.parseXULToFragment(`
				<spacer id="titlebar-spacer" flex="1"/>
				<hbox class="titlebar-buttonbox-container echelon-custom-buttonbox" skipintoolbarset="true">
					<hbox class="titlebar-buttonbox">
						<toolbarbutton class="titlebar-button titlebar-min" command="cmd_minimizeWindow" data-l10n-id="browser-window-minimize-button" tooltiptext="Minimize"></toolbarbutton>
						<toolbarbutton class="titlebar-button titlebar-max" command="cmd_maximizeWindow" data-l10n-id="browser-window-maximize-button" tooltiptext="Maximize"></toolbarbutton>
						<toolbarbutton class="titlebar-button titlebar-restore" command="cmd_restoreWindow" data-l10n-id="browser-window-restore-down-button" tooltiptext="Restore Down"></toolbarbutton>
						<toolbarbutton class="titlebar-button titlebar-close" command="cmd_closeWindow" data-l10n-id="browser-window-close-button" tooltiptext="Close"></toolbarbutton>
					</hbox>
				</hbox>
			`);
			e.appendChild(echelonTitlebarButtonBox);
		});
	});

	waitForElement(".titlebar-buttonbox-container").then(e => {
		for (const elem of document.querySelectorAll(".titlebar-buttonbox-container")) {
			let echelonPrivateBrowsing = window.MozXULElement.parseXULToFragment(`
				<hbox id="private-browsing-indicator-titlebar">
					<hbox class="private-browsing-indicator"/>
				</hbox>
			`);
			elem.insertBefore(echelonPrivateBrowsing, elem.querySelector(".titlebar-buttonbox"));
		};
	});

	function replacePrivateBrowsing(indicator) {
		for (const elem of indicator) {
			let echelonPrivateBrowsing = window.MozXULElement.parseXULToFragment(`
				<hbox class="private-browsing-indicator"/>
			`);
			elem.replaceWith(echelonPrivateBrowsing);
		}
	}

	waitForElement(".private-browsing-indicator-with-label").then(e => {
		replacePrivateBrowsing(document.querySelectorAll(".private-browsing-indicator-with-label"));
	});
	
	waitForElement("#private-browsing-indicator-with-label").then(e => {
		replacePrivateBrowsing(document.querySelectorAll("#private-browsing-indicator-with-label"));
	});
}
