      const { EchelonThemeManager } = ChromeUtils.importESModule("chrome://modules/content/EchelonThemeManager.sys.mjs");
      let g_themeManager = new EchelonThemeManager;
      g_themeManager.init(
        document.documentElement,
        { style: true }
      );