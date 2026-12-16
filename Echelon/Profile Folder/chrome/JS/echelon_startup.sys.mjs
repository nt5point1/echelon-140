// ==UserScript==
// @name			Echelon :: Startup
// @description 	Sets Echelon's default prefs and registers the selected branding package.
// ==/UserScript==

import { PrefUtils } from "chrome://userscripts/content/echelon_utils.sys.mjs";

// Echelon's config.js sets the same prefs and registers the same branding package. This
// module repeats that for loaders that don't use Echelon's config.js. Both run before the
// first window opens, so they apply to the whole session. Default-branch prefs are never saved.
const defaults = Services.prefs.getDefaultBranch("");

// Old smooth scroll
defaults.setStringPref("general.smoothScroll.currentVelocityWeighting", ".25");
defaults.setIntPref("general.smoothScroll.mouseWheel.durationMaxMS", 400);
defaults.setIntPref("general.smoothScroll.mouseWheel.durationMinMS", 200);
defaults.setStringPref("general.smoothScroll.stopDecelerationWeighting", ".4");

// Enable CSS
defaults.setBoolPref("toolkit.legacyUserProfileCustomizations.stylesheets", true);
// Restore old search panel
defaults.setBoolPref("browser.search.widget.new", false);

/**
 * Registers the chrome://branding package of the selected Echelon branding.
 * Returns false when default branding is selected or the package is missing.
 */
function registerBranding()
{
	const brand = PrefUtils.tryGetStringPref("Echelon.Option.Branding");
	if (!brand) return false;

	const manifest = Services.dirsvc.get("UChrm", Ci.nsIFile);
	manifest.append("branding");
	manifest.append(brand);
	if (PrefUtils.tryGetBoolPref("Echelon.Appearance.NewLogo"))
		manifest.append("new");
	manifest.append("chrome.manifest");
	if (!manifest.exists()) return false;

	Components.manager.QueryInterface(Ci.nsIComponentRegistrar).autoRegister(manifest);
	return true;
}

registerBranding();

// Switch the logo package before the home and new-tab pages reload for a new preset.
Services.prefs.addObserver("Echelon.Appearance.NewLogo", () => {
	if (!registerBranding()) return;
	// Both manifests use the same chrome://branding image URLs.
	Cc["@mozilla.org/image/tools;1"].getService(Ci.imgITools)
		.getImgCacheForDocument(null).clearCache(true);
});
