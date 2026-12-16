// ==UserScript==
// @name			Echelon :: Menu Bar
// @description 	Links title bar and menu bar visibility in Strata.
// @author			aubymori
// @include			main
// ==/UserScript==

{
    var { PrefUtils, waitForElement } = ChromeUtils.importESModule("chrome://userscripts/content/echelon_utils.sys.mjs");
    waitForElement = waitForElement.bind(window);

    waitForElement("#toolbar-menubar").then(menubar => {
        const stylePref = "Echelon.Appearance.Style";
        const titlebarPref = "browser.tabs.inTitlebar";

        function updateMenubar()
        {
            // Unticking Title Bar keeps a visible menu bar alongside the Firefox button.
            if (PrefUtils.tryGetIntPref(stylePref) < ECHELON_LAYOUT_AUSTRALIS &&
                PrefUtils.tryGetIntPref(titlebarPref) == 0)
                window.setToolbarVisibility(menubar, true);
        }

        function isAutoHidden(value)
        {
            // Firefox 153 uses a bare autohide attribute; older versions used "true".
            return value != null && value != "false";
        }

        const observer = new MutationObserver(([change]) => {
            if (PrefUtils.tryGetIntPref(stylePref) >= ECHELON_LAYOUT_AUSTRALIS)
                return;

            const autoHidden = isAutoHidden(menubar.getAttribute("autohide"));
            if (autoHidden == isAutoHidden(change.oldValue))
                return;

            const titlebar = autoHidden ? 1 : 0;
            if (PrefUtils.tryGetIntPref(titlebarPref) != titlebar)
                Services.prefs.setIntPref(titlebarPref, titlebar);
        });
        observer.observe(menubar, { attributeFilter: ["autohide"], attributeOldValue: true });
        Services.prefs.addObserver(titlebarPref, updateMenubar);
        window.addEventListener("unload", () => {
            observer.disconnect();
            Services.prefs.removeObserver(titlebarPref, updateMenubar);
        }, { once: true });
    });
}