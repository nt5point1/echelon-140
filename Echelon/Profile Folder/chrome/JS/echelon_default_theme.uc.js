// ==UserScript==
// @name			Echelon :: Default Theme
// @description 	Adds an attribute to the root element specifying whether or not the theme is the default Light/Dark theme.
// @author			aubymori
// @include			main
// ==/UserScript==

{   
    // Frame and text colors of the built-in themes, as Firefox 140 set them.
    const BUILTIN_COLORS = {
        "firefox-compact-light@mozilla.org": ["rgb(234, 234, 237)", "rgb(21, 20, 26)"],
        "firefox-compact-dark@mozilla.org": ["rgb(28, 27, 34)", "rgb(251, 251, 254)"],
    };

    function updateThemeAttr()
    {
        let root = document.documentElement;
        // Only Firefox 153 has this attribute. It is always up to date, the pref can lag behind.
        let effectiveId = root.getAttribute("theme-effective-id");
        let id = effectiveId || PrefUtils.tryGetStringPref("extensions.activeThemeID");
        
        switch (id)
        {
            case "firefox-compact-light@mozilla.org":
                root.setAttribute("default-light-theme", "true");
                root.setAttribute("compact-theme", "true");
                root.removeAttribute("default-dark-theme");
                break;
            case "firefox-compact-dark@mozilla.org":
                root.setAttribute("default-dark-theme", "true");
                root.setAttribute("compact-theme", "true");
                root.removeAttribute("default-light-theme");
                break;
            default:
                root.removeAttribute("default-light-theme");
                root.removeAttribute("default-dark-theme");
                root.removeAttribute("compact-theme");
                break;
        }

        // 153 no longer treats the built-in light and dark themes as lightweight themes.
        if (effectiveId && BUILTIN_COLORS[id])
        {
            root.toggleAttribute("lwtheme", true);
            root.toggleAttribute("lwtheme-brighttext", id == "firefox-compact-dark@mozilla.org");
            root.style.setProperty("--lwt-accent-color", BUILTIN_COLORS[id][0]);
            root.style.setProperty("--lwt-text-color", BUILTIN_COLORS[id][1]);
        }

        // 153 leaves these empty, but the styles match ="true".
        for (let name of ["lwtheme", "lwtheme-brighttext"])
        {
            if (root.hasAttribute(name)) root.setAttribute(name, "true");
        }

        // The selected Australis tab repaints the theme's backgrounds. Gradients have no size of
        // their own, so stretch them over the toolbars instead of the whole window.
        root.style.setProperty("--echelon-lwt-background-size", root.style.getPropertyValue("--lwt-additional-images")
            .split(/,\s*(?=url\(|[a-z-]+-gradient\()/)
            .map(layer => layer.includes("-gradient(") ? "100% var(--echelon-toolbox-height, 100%)" : "auto")
            .join(", "));
    }

    new ResizeObserver(([entry]) =>
        document.documentElement.style.setProperty("--echelon-toolbox-height", entry.target.clientHeight + "px")
    ).observe(document.getElementById("navigator-toolbox"));

    window.addEventListener("windowlwthemeupdate", updateThemeAttr);
    Services.prefs.addObserver("extensions.activeThemeID", updateThemeAttr);
    updateThemeAttr();
}
