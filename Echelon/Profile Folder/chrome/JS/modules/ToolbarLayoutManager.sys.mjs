import { PrefUtils } from "chrome://userscripts/content/echelon_utils.sys.mjs";

/**
 * The default buttons of the navigation toolbar and the Australis panel, as in old
 * Firefox versions.
 *
 * Firefox gets these as its own defaults, so "Restore Defaults" in customize mode uses
 * them too. Replaces Echelon 1's EchelonLayoutTemplateManager.
 */

const STYLE_AUSTRALIS = 6;
const AREA_PANEL = "PanelUI-contents";

// Firefox 4 to 14. These didn't have the downloads button by default, but without it
// there is no way to see downloads from the toolbar.
const STRATA_LAYOUT = [
    "back-button",
    "forward-button",
    "urlbar-container",
    "stop-reload-button",
    "search-container",
    "home-button",
    "downloads-button",
    "bookmarks-menu-button"
];

// Firefox 29 to 56
const AUSTRALIS_LAYOUT = [
    "back-button",
    "forward-button",
    "urlbar-container",
    "stop-reload-button",
    "search-container",
    "bookmarks-menu-button",
    "downloads-button",
    "home-button"
];

export const PANEL_LAYOUT = [
    "edit-controls",
    "zoom-controls",
    "new-window-button",
    "privatebrowsing-button",
    "save-page-button",
    "print-button",
    "history-panelmenu",
    "fullscreen-button",
    "find-button",
    "preferences-button",
    "echelon-button",
    "add-ons-button",
    "developer-button"
];

// Newer buttons that old versions didn't have
const MODERN_WIDGETS = [
    "firefox-view-button",
    "fxa-toolbar-menu-button",
    "library-button",
    "save-to-pocket-button",
    "sidebar-button",
    "vertical-spacer" // echelon_layout.uc.js removes this one
];

const STOCK_FALLBACK = {
    "nav-bar": ["unified-extensions-button"],
    "TabsToolbar": ["tabbrowser-tabs", "new-tab-button", "alltabs-button"]
};

export class ToolbarLayoutManager
{
    // Firefox's own defaults, by area
    static stock = {};

    /**
     * Replaces Firefox's default buttons with the ones of the current style. This doesn't
     * move anything yet.
     *
     * @returns {Object<string, string[]>}  The default buttons by area.
     */
    static updateDefaults({ CustomizableUI })
    {
        const navbar = CustomizableUI.AREA_NAVBAR;
        const tabs = CustomizableUI.AREA_TABSTRIP;
        const layout = PrefUtils.tryGetIntPref("Echelon.Appearance.Style", 0) >= STYLE_AUSTRALIS
            ? AUSTRALIS_LAYOUT
            : STRATA_LAYOUT;

        // Some of Firefox's buttons have to stay, like the extensions button.
        const stockWithout = (area, unwanted) =>
        {
            // Firefox 128 doesn't have this function.
            this.stock[area] ??= CustomizableUI.getDefaultPlacementsForArea?.(area)
                ?? STOCK_FALLBACK[area];
            return this.stock[area].filter(id =>
                !unwanted.includes(id) && !MODERN_WIDGETS.includes(id) && !CustomizableUI.isSpecialWidget(id));
        };

        const defaults = {
            [navbar]: [...layout, ...stockWithout(navbar, layout)],
            [tabs]: stockWithout(tabs, [])
        };
        if (CustomizableUI.areas.includes(AREA_PANEL))
            defaults[AREA_PANEL] = PANEL_LAYOUT;

        // Firefox changes these arrays, so it gets copies.
        for (const [area, ids] of Object.entries(defaults))
            CustomizableUI.registerArea(area, { defaultPlacements: [...ids] });

        return defaults;
    }

    /**
     * Moves the buttons to their default places. Unlike "Restore Defaults", this keeps the
     * theme and the buttons of add-ons.
     *
     * @param {Window} win  Any browser window. The layout is shared by all of them.
     */
    static applyDefaultLayout(win)
    {
        const { CustomizableUI } = win;
        const navbar = CustomizableUI.AREA_NAVBAR;

        const defaults = this.updateDefaults(win);

        CustomizableUI.beginBatchUpdate();
        try
        {
            const unwanted = [
                ...MODERN_WIDGETS,
                // The empty space around the address bar
                ...CustomizableUI.getWidgetIdsInArea(navbar).filter(id => CustomizableUI.isSpecialWidget(id))
            ];
            for (const id of unwanted)
            {
                if (CustomizableUI.getPlacementOfWidget(id) && CustomizableUI.isWidgetRemovable(id))
                    CustomizableUI.removeWidgetFromArea(id);
            }

            for (const area of [navbar, AREA_PANEL])
            {
                defaults[area]?.forEach((id, position) =>
                    CustomizableUI.addWidgetToArea(id, area, position));
            }
        }
        finally
        {
            // Without this, customization stays broken until the browser is restarted.
            CustomizableUI.endBatchUpdate();
        }

        // Lets LayoutManager join the back, forward and reload buttons to the address bar.
        CustomizableUI.dispatchToolboxEvent("customizationchange");
    }
}
