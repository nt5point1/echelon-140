function EchelonStartup() {}

EchelonStartup.prototype = {
	QueryInterface: ChromeUtils.generateQI(["nsIObserver"]),

	observe()
	{
		ChromeUtils.importESModule("chrome://echelon-xul-theme/content/startup.sys.mjs");
	}
};

function NSGetFactory()
{
	return {
		createInstance(iid)
		{
			return new EchelonStartup().QueryInterface(iid);
		}
	};
}
