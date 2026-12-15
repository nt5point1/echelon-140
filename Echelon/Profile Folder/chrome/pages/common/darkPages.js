// For pages that have to be dark before anything is drawn. Sets "echelon-dark", see EchelonThemeManager.
ChromeUtils.importESModule("chrome://modules/content/EchelonThemeManager.sys.mjs")
    .EchelonThemeManager.prototype.initDark.call({ root: document.documentElement });
