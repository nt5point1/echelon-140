// ==UserScript==
// @name			Echelon :: Chrome Margins
// @description 	Changes the window title formats.
// @author			aubymori
// @include			main
// ==/UserScript===

function chromeMargin() {
    // Popups keep their native titlebar even when normal windows draw tabs in it.
    let root = document.documentElement;
    if (AppConstants.platform != "win" || root.getAttribute("tabsintitlebar") != "true")
        return;

    let style = PrefUtils.tryGetIntPref("Echelon.Appearance.Style");
    let margin = style < ECHELON_LAYOUT_FF14 ? "0,1,1,1" : "0,2,2,2";
    root.setAttribute("chromemargin", margin);
}

// TabsInTitlebar resets the margins whenever it enables the custom titlebar.
new MutationObserver(chromeMargin).observe(document.documentElement, { attributeFilter: ["tabsintitlebar"] });
Services.prefs.addObserver("Echelon.Appearance.Style", chromeMargin);
window.addEventListener("unload", () => Services.prefs.removeObserver("Echelon.Appearance.Style", chromeMargin), { once: true });
chromeMargin();