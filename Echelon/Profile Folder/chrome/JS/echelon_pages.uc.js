// ==UserScript==
// @name			Echelon :: About Pages
// @description 	Manages the custom about: pages of Echelon.
// @author			aubymori, ephemeralViolette
// @include			main
// ==/UserScript==

{
    const ABOUT_PAGES = {
        "newtab": "chrome://userchrome/content/pages/home/home.xhtml",
        "home": "chrome://userchrome/content/pages/home/home.xhtml",
        "privatebrowsing": "chrome://userchrome/content/pages/privatebrowsing/privatebrowsing.xhtml",
        "echelon": "chrome://userchrome/content/pages/options/options.xhtml",
        "wizard": "chrome://userchrome/content/windows/wizard/wizard.xhtml",
    };
    const { AboutPageManager } = ChromeUtils.importESModule("chrome://modules/content/AboutPageManager.sys.mjs");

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
