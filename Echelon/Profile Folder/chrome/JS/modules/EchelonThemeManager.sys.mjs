import { AppConstants } from "resource://gre/modules/AppConstants.sys.mjs";

let { PrefUtils } = ChromeUtils.importESModule("chrome://userscripts/content/echelon_utils.sys.mjs");

const APPMENU_TINT_PREF = "Echelon.Appearance.AppmenuTint.Color";
// Default-branch prefs are never saved, so set this every session for every reader (browser, options).
Services.prefs.getDefaultBranch("").setStringPref(APPMENU_TINT_PREF, "#e5801f");

export class EchelonThemeManager
{
	root = null;

	static #prefToAttr(pref)
	{
		return pref.replace(/\./g, "-").toLowerCase();
	}
	
	init(root, config = { style: true })
	{
		this.root = root;
		if (!root)
		{
			throw new Error("Root not specified");
		}
		
		if (config?.style)
		{
			this.refreshTheme();
			const refresh = this.refreshTheme.bind(this);
			const win = root.ownerDocument.defaultView;
			PrefUtils.observe(win, "Echelon.Appearance.systemStyle", refresh);
			PrefUtils.observe(win, "Echelon.Appearance.Style", refresh);
		}

		if (config?.dark)
		{
			this.initDark(config.dark == "always");
		}

		if (config?.bools && Array.isArray(config.bools))
		{
			for (const bool of config.bools)
			{
				this.registerBoolAttributeUpdateObserver(bool, EchelonThemeManager.#prefToAttr(bool));
			}
		}

		if (config?.nocturneBranding)
		{
			// Nocturne ships its own autoconfig, so Echelon can't register a branding package there.
			// With default branding, the appmenu button gets Nocturne purple from CSS instead.
			// Branding changes need a restart, so this is evaluated once per window.
			root.toggleAttribute("echelon-nocturne-branding",
				AppConstants.MOZ_APP_NAME == "nocturne" && PrefUtils.tryGetStringPref("Echelon.Option.Branding") == "");
		}

		if (config?.appmenuTint)
		{
			// Applied only while Echelon.Appearance.AppmenuTint.Enabled sets its root attribute (see bools).
			const update = () => root.style.setProperty("--echelon-appmenu-tint", PrefUtils.tryGetStringPref(APPMENU_TINT_PREF));
			update();
			PrefUtils.observe(root.ownerDocument.defaultView, APPMENU_TINT_PREF, update);
		}
	}

	/*
	 * Sets "echelon-dark" on a page while the browser theme is dark. Unless it is for a page
	 * that should always follow the theme, the user has to turn dark pages on.
	 */
	initDark(always = false)
	{
		const pref = "Echelon.Appearance.DarkPages";
		const win = this.root.ownerDocument.defaultView;
		const browserWin = win.windowRoot?.ownerGlobal ?? win.browsingContext?.topChromeWindow;
		const browserRoot = browserWin?.document.documentElement;
		if (!browserRoot) return;

		const update = () => this.root.toggleAttribute("echelon-dark",
			(always || PrefUtils.tryGetBoolPref(pref)) && browserRoot.hasAttribute("lwtheme-brighttext"));

		const observer = new browserWin.MutationObserver(update);
		observer.observe(browserRoot, { attributeFilter: ["lwtheme-brighttext"] });
		win.addEventListener("unload", () => observer.disconnect(), { once: true });
		PrefUtils.observe(win, pref, update);
		update();
	}

	refreshTheme()
	{
		let platform = PrefUtils.tryGetStringPref("Echelon.Appearance.systemStyle");
		let style = PrefUtils.tryGetIntPref("Echelon.Appearance.Style");
		
		for (let attr of this.root.getAttributeNames())
		{
			if (attr.indexOf("echelon-style-") > -1)
			{
				this.root.removeAttribute(attr);
			}
		}
		
		for (let i = 1; i <= style; i++)
		{
			this.root.setAttribute(`echelon-style-${i}`, "true");
		}

		/* Set platform style */
		this.root.setAttribute("echelon-system-style", platform);
	}
	
	refreshPrefBoolAttribute(prefName, attrName)
	{
		let value = PrefUtils.tryGetBoolPref(prefName);
		
		if (value)
		{
			this.root.setAttribute(attrName, "true");
		}
		else
		{
			this.root.removeAttribute(attrName);
		}
	}
	
	registerBoolAttributeUpdateObserver(prefName, attrName)
	{
		this.refreshPrefBoolAttribute(prefName, attrName);
		PrefUtils.observe(this.root.ownerDocument.defaultView, prefName, () => this.refreshPrefBoolAttribute(prefName, attrName));
	}
}