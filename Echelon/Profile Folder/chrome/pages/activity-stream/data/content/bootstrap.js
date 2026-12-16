// Parent-process chrome pages cannot run Firefox 57's inline loader.
{
  ChromeUtils.importESModule("chrome://modules/content/EchelonThemeManager.sys.mjs")
    .EchelonThemeManager.prototype.initDark.call({ root: document.documentElement });

  const root = "chrome://userchrome/content/pages/activity-stream/";

  const scripts = [
    "search/contentSearchMediator.js",
    "search/contentSearchUI.js",
    "vendor/react.js",
    "vendor/react-dom.js",
    "vendor/react-intl.js",
    "vendor/redux.js",
    "vendor/react-redux.js",
    "data/content/activity-stream.bundle.js"
  ];
  if (document.currentScript.hasAttribute("data-prerendered")) {
    scripts.unshift("data/content/activity-stream-initial-state.js");
  }
  document.addEventListener("DOMContentLoaded", () => {
    ChromeUtils.importESModule(root + "lib/ActivityStream.sys.mjs").ActivityStreamBootstrap.activityStream.connect(window);
    for (const src of scripts) {
      const script = document.createElement("script");
      script.async = false;
      script.src = root + src;
      document.body.appendChild(script);
    }
  }, { once: true });
}
