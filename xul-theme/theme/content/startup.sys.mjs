const { USER_SHEET } = Ci.nsIStyleSheetService;
const sheets = Cc["@mozilla.org/content/style-sheet-service;1"].getService(Ci.nsIStyleSheetService);

function registerPackages()
{
	const registry = Cc["@mozilla.org/chrome/chrome-registry;1"].getService(Ci.nsIChromeRegistry);
	const manifest = registry.convertChromeURL(Services.io.newURI(import.meta.url))
		.QueryInterface(Ci.nsIFileURL).file.parent.parent;
	for (const name of ["chrome", "utils", "chrome.manifest"])
		manifest.append(name);
	Components.manager.QueryInterface(Ci.nsIComponentRegistrar).autoRegister(manifest);
}

function loadStyles()
{
	sheets.loadAndRegisterSheet(
		Services.io.newURI("chrome://userchrome/content/userContent.css"), USER_SHEET);

	const userChrome = sheets.preloadSheet(
		Services.io.newURI("chrome://userchrome/content/userChrome.css"), USER_SHEET);
	Services.obs.addObserver((document) =>
	{
		const window = document.defaultView;
		if (window?.docShell?.itemType == Ci.nsIDocShellTreeItem.typeChrome)
			window.windowUtils.addSheet(userChrome, Ci.nsIDOMWindowUtils.USER_SHEET);
	}, "document-element-inserted");
}

registerPackages();
loadStyles();
ChromeUtils.importESModule("chrome://userchromejs/content/boot.sys.mjs");
