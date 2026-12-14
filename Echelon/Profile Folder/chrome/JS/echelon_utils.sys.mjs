// ==UserScript==
// @name			 Echelon :: Utils
// @description 	 Common utilities for Echelon scripts.
// @author			 ephemeralViolette
// @include			 main
// @include          chrome://browser/content/browser.xhtml
// @include			 chrome://browser/content/aboutDialog.xhtml
// @loadOrder        1
// @backgroundmodule
// ==/UserScript==

let brandBundle = Services.strings.createBundle("chrome://branding/locale/brand.properties");

function renderElement(nodeName, attrMap = {}, childrenArr = [])
{
	let namespace = "html";
	let nodeNameParts = nodeName.split(":");
	let name = nodeName;
	
	if (nodeNameParts.length > 1)
	{
		namespace = nodeNameParts[0];
		name = nodeNameParts[1];
	}
	
	let element = null;
	switch (namespace)
	{
		case "html":
			element = this.document.createElement(name);
			break;
		case "xul":
			element = this.document.createXULElement(name);
			break;
		default:
			throw new Error(`Invalid element namespace for ${namespace}:${name}`);
	}
	
	for (var key in attrMap)
	{
		element.setAttribute(key, attrMap[key]);
	}
	
	for (var i = 0, j = childrenArr.length; i < j; i++)
	{
		element.appendChild(childrenArr[i]);
	}
	
	return element;
}

async function waitForElement(query, parent = null, timeout = 10000)
{
	// If parent is not provided, get the current browser window's document
	if (!parent) {
		let win = Services.wm.getMostRecentWindow("navigator:browser");
		if (!win) {
			// If no window exists yet, wait for one
			return new Promise((resolve) => {
				Services.obs.addObserver(function observer(subject) {
					Services.obs.removeObserver(observer, "browser-delayed-startup-finished");
					waitForElement(query, null, timeout).then(resolve);
				}, "browser-delayed-startup-finished");
			});
		}
		parent = win.document;
	}
	
	let startTime = Date.now();
	let win = parent.ownerGlobal || parent.defaultView;
	
	while (parent.querySelector(query) == null)
	{
		if (timeout > -1 && Date.now() > startTime + timeout)
		{
			return null;
		}
		await new Promise(r => win.requestAnimationFrame(r));
	}
	
	return parent.querySelector(query);
}

class PrefUtils
{
	static observe(win, name, observer)
	{
		Services.prefs.addObserver(name, observer);
		win.addEventListener("unload", () => Services.prefs.removeObserver(name, observer), { once: true });
	}

	static #internalTryGetPref(name, fallback, func)
	{
		let result = fallback;
		try
		{
			result = func(name);
		}
		catch (e) {}
		return result;
	}

	static tryGetBoolPref(name, fallback = false)
	{
		return this.#internalTryGetPref(name, fallback, Services.prefs.getBoolPref);
	}

	static tryGetIntPref(name, fallback = 0)
	{
		return this.#internalTryGetPref(name, fallback, Services.prefs.getIntPref);
	}

	static tryGetStringPref(name, fallback = "")
	{
		return this.#internalTryGetPref(name, fallback, Services.prefs.getStringPref);
	}

	static #internalTrySetPref(name, value, func)
	{
		try
		{
			func(name, value);
		}
		catch (e) {}
	}

	static trySetBoolPref(name, value)
	{
		this.#internalTrySetPref(name, value, Services.prefs.setBoolPref);
	}

	static trySetIntPref(name, value)
	{
		this.#internalTrySetPref(name, value, Services.prefs.setIntPref);
	}

	static trySetStringPref(name, value)
	{
		this.#internalTrySetPref(name, value, Services.prefs.setStringPref);
	}
}

class BrandUtils
{	
	static bundle = Services.strings.createBundle("chrome://branding/locale/brand.properties");

	static getBrandingKey(key)
	{
		return this.bundle.GetStringFromName(key);
	}
}

class VersionUtils {
    static async getEchelonVer() {
        try {
            const response = await fetch("chrome://userchrome/content/version.json");
			const data = await response.json();

			const version = data.version;

            return version;

        } catch (error) {
            console.error('Error fetching JSON:', error);
            throw error;
        }
    }
}

class ThemeUtils
{
    static stylePreset = {
		0: { // Firefox 4
			"style": "0",
			"pageStyle": "0",
			"basedOn": "4.0",
			"newlogo": false
		},
		1: { // Firefox 5
			"style": "1",
			"pageStyle": "0",
			"basedOn": "5.0",
			"newlogo": false
		},
		2: { // Firefox 6
			"style": "2",
			"pageStyle": "0",
			"basedOn": "6.0",
			"newlogo": false
		},
		3: { // Firefox 8
			"style": "3",
			"pageStyle": "1",
			"basedOn": "8.0",
			"newlogo": false
		},
		4: { // Firefox 10
			"style": "4",
			"pageStyle": "1",
			"basedOn": "10.0",
			"newlogo": false
		},
        5: { // Firefox 14
			"style": "5",
			"pageStyle": "2",
			"basedOn": "14.0",
			"newlogo": false
		},
        6: { // Firefox 28
			"style": "5",
			"pageStyle": "3",
			"basedOn": "28.0",
			"newlogo": true
		},
        7: { // Firefox 29
			"style": "6",
			"pageStyle": "3",
			"basedOn": "29.0",
			"newlogo": true
		},
		8: { // Firefox 56
			"style": "7",
			"pageStyle": "4",
			"basedOn": "56.0.2",
			"newlogo": true
		}
	};

    static getPreferredPreset() {
		let prefChoice = PrefUtils.tryGetIntPref("Echelon.Appearance.Preset");

        if (Object.keys(ThemeUtils.stylePreset).includes(`${prefChoice}`)) {
            return `${prefChoice}`;
        } else {
            return "0";
        }
    }

    static getPresetKey(key) {
        let prefChoice = ThemeUtils.getPreferredPreset();

		return ThemeUtils.stylePreset[prefChoice][key];
    }

    static setStylePreset() {
        PrefUtils.trySetIntPref("Echelon.Appearance.Style", ThemeUtils.getPresetKey("style"));
        PrefUtils.trySetIntPref("Echelon.Appearance.Homepage.Style", ThemeUtils.getPresetKey("pageStyle"));
        PrefUtils.trySetBoolPref("Echelon.Appearance.NewLogo", ThemeUtils.getPresetKey("newlogo"));
    }
}

const presetObserver = {
    observe: function (subject, topic, data) {
        if (topic == "nsPref:changed")
            ThemeUtils.setStylePreset();
    },
};

Services.prefs.addObserver("Echelon.Appearance.Preset", presetObserver, false);

// The startup manifest selects the initial logo. Switch the same chrome
// package before the home and new-tab pages reload for a new preset.
Services.prefs.addObserver("Echelon.Appearance.NewLogo", () => {
    const brand = PrefUtils.tryGetStringPref("Echelon.Option.Branding");
    if (!brand) return;

    const manifest = Services.dirsvc.get("UChrm", Ci.nsIFile);
    manifest.append("branding");
    manifest.append(brand);
    if (PrefUtils.tryGetBoolPref("Echelon.Appearance.NewLogo"))
        manifest.append("new");
    manifest.append("chrome.manifest");
    if (!manifest.exists()) return;

    Components.manager.QueryInterface(Ci.nsIComponentRegistrar).autoRegister(manifest);
    // Both manifests use the same chrome://branding image URLs.
    Cc["@mozilla.org/image/tools;1"].getService(Ci.imgITools)
        .getImgCacheForDocument(null).clearCache(true);
});

export { PrefUtils, BrandUtils, waitForElement, renderElement, VersionUtils, ThemeUtils };

