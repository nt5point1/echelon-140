// ==UserScript==
// @name			Echelon :: About Pages
// @description 	Manages the custom about: pages of Echelon.
// @author			aubymori, ephemeralViolette
// @include			main
// ==/UserScript==

{
    const ABOUT_PAGES = {
        "privatebrowsing": "chrome://userchrome/content/pages/privatebrowsing/privatebrowsing.xhtml",
        "echelon": "chrome://userchrome/content/pages/options/options.xhtml",
        "wizard": "chrome://userchrome/content/windows/wizard/wizard.xhtml",
    };
    const { AboutPageManager } = ChromeUtils.importESModule("chrome://modules/content/AboutPageManager.sys.mjs");

    function registerHomePages(prerenderChanged = false) {
        const root = "chrome://userchrome/content/pages/activity-stream/";
        const { ActivityStreamBootstrap } = ChromeUtils.importESModule(root + "lib/ActivityStream.sys.mjs");
        let uri = "chrome://userchrome/content/pages/home/home.xhtml";
        if (Services.prefs.getIntPref("Echelon.Appearance.Homepage.Style", 0) == 5) {
            // DefaultPrefs writes this preference during the first init.
            if (prerenderChanged && !ActivityStreamBootstrap.activityStream)
                return;
            ActivityStreamBootstrap.init();
            const prerender = Services.prefs.getBoolPref("Echelon.ActivityStream.prerender");
            uri = root + "data/content/activity-stream" + (prerender ? "-prerendered" : "") + ".html";
        } else {
            // Like Firefox 57 when Activity Stream was disabled.
            ActivityStreamBootstrap.uninit();
        }
        if (AboutPageManager.registeredPages.home?.factory.uri != uri) {
            AboutPageManager.registerPage("home", uri);
            AboutPageManager.registerPage("newtab", uri);
        }
    }

    function updateHomePages(subject, topic, pref) {
        registerHomePages(pref == "Echelon.ActivityStream.prerender");
        // A preloaded document isn't in gBrowser.tabs and would otherwise
        // show the old style the next time the user opens a tab.
        NewTabPagePreloading.removePreloadedBrowser(window);
    }

    registerHomePages();
    PrefUtils.observe(window, "Echelon.Appearance.Homepage.Style", updateHomePages);
    PrefUtils.observe(window, "Echelon.ActivityStream.prerender", updateHomePages);

    for (const page in ABOUT_PAGES)
    {
        AboutPageManager.registerPage(
            page,
            ABOUT_PAGES[page]
        );
    }
}

// Presets can change both preferences together. Reload each loaded page once.
{
    let pending;
    function reloadStyledPages() {
        clearTimeout(pending);
        pending = setTimeout(() => {
            for (const tab of gBrowser.tabs) {
                if (!tab.linkedPanel)
                    continue;
                const browser = tab.linkedBrowser;
                if (browser.currentURI.spec == "about:newtab" || browser.currentURI.spec == "about:home")
                    browser.reload();
            }
        }, 0);
    }

    PrefUtils.observe(window, "Echelon.Appearance.Homepage.Style", reloadStyledPages);
    PrefUtils.observe(window, "Echelon.Appearance.NewLogo", reloadStyledPages);
}

// Firefox's own pages that Echelon styles (see userContent.css) need the style attributes too.
{
    const { EchelonThemeManager } = ChromeUtils.importESModule("chrome://modules/content/EchelonThemeManager.sys.mjs");

    window.addEventListener("DOMContentLoaded", (e) => {
        const url = e.target.documentURI?.split(/[?#]/)[0];
        if (url == "about:preferences" || url == "about:addons")
            new EchelonThemeManager().init(e.target.documentElement, { style: true, dark: true });
    }, true);
}
