let { PrefUtils, VersionUtils } = ChromeUtils.importESModule("chrome://userscripts/content/echelon_utils.sys.mjs");
let { ctypes } = ChromeUtils.importESModule("resource://gre/modules/ctypes.sys.mjs");
var { AppConstants } = ChromeUtils.importESModule("resource://gre/modules/AppConstants.sys.mjs");
let gOptionsBundle = document.getElementById("optionsBundle");
let ncpQueryResult = window.matchMedia("(-moz-ev-native-controls-patch)");

ChromeUtils.defineESModuleGetters(window, {
    EchelonThemeManager: "chrome://modules/content/EchelonThemeManager.sys.mjs",
    EchelonUpdateChecker: "chrome://userscripts/content/modules/EchelonUpdateChecker.sys.mjs",
});

let g_themeManager = new EchelonThemeManager;
g_themeManager.init(
    document.documentElement,
    {
        style: true,
        dark: "always",
        bools: [
            "Echelon.Appearance.Blue",
            "Echelon.Appearance.NewLogo"
        ]
    }
);

function getWinVer()
{
    if (Services.appinfo.OS != "WINNT")
    {
        return "Not applicable";
    }

    let kernel32 = ctypes.open("kernel32.dll");

    let OSVERSIONINFOW = new ctypes.StructType("OSVERSIONINFOW", [
        {"dwOSVersionInfoSize": ctypes.uint32_t},
        {"dwMajorVersion": ctypes.uint32_t},
        {"dwMinorVersion": ctypes.uint32_t},
        {"dwBuildNumber": ctypes.uint32_t},
        {"dwPlatformId": ctypes.uint32_t},
        {"szCDSVersion": new ctypes.ArrayType(ctypes.char16_t, 128)}
    ]);

    let GetVersionExW = kernel32.declare(
        "GetVersionExW",
        ctypes.winapi_abi,
        ctypes.int32_t,
        OSVERSIONINFOW.ptr
    );

    let osv = new OSVERSIONINFOW();
    osv.dwOSVersionInfoSize = OSVERSIONINFOW.size;
    if (GetVersionExW(osv.address()))
    {
        return `${osv.dwMajorVersion}.${osv.dwMinorVersion}.${osv.dwBuildNumber}`;
    }
    return "Failed";
}

function getTrueWinVer()
{
    if (Services.appinfo.OS != "WINNT")
    {
        return "Not applicable";
    }

    let ntdll = ctypes.open("ntdll.dll");

    let RTL_OSVERSIONINFOW = new ctypes.StructType("RTL_OSVERSIONINFOW", [
        {"dwOSVersionInfoSize": ctypes.uint32_t},
        {"dwMajorVersion": ctypes.uint32_t},
        {"dwMinorVersion": ctypes.uint32_t},
        {"dwBuildNumber": ctypes.uint32_t},
        {"dwPlatformId": ctypes.uint32_t},
        {"szCDSVersion": new ctypes.ArrayType(ctypes.char16_t, 128)}
    ]);

    let RtlGetVersion = ntdll.declare(
        "RtlGetVersion",
        ctypes.winapi_abi,
        ctypes.int32_t,
        RTL_OSVERSIONINFOW.ptr
    );

    let osv = new RTL_OSVERSIONINFOW();
    osv.dwOSVersionInfoSize = RTL_OSVERSIONINFOW.size;
    if (RtlGetVersion(osv.address()) == 0)
    {
        return `${osv.dwMajorVersion}.${osv.dwMinorVersion}.${osv.dwBuildNumber}`;
    }
    return "Failed";
}

document.querySelector(".restart-later-button").addEventListener("click",  function () {
    document.querySelector("[data-modal='restart-needed']").visibility("hide");
});

document.querySelector(".restart-now-button").addEventListener("click",  function () {
    getMainWindow().UC_API.Runtime.restart(true);
});

const restartPrompt = {
	observe: function (subject, topic, data) {
		if (topic == "nsPref:changed")
			document.querySelector("[data-modal='restart-needed']").visibility("show");
	},
};

PrefUtils.observe(window, "Echelon.Option.Branding", restartPrompt);

function switchCategory(event)
{
    let section = document.getElementById(this.value);
    if (section)
    {
        let selected = document.querySelector(`.section[selected="true"]`);
        selected && selected.removeAttribute("selected");
        section.setAttribute("selected", "true");
    }
}
document.getElementById("categories").addEventListener("select", switchCategory);

const gPrefHandler = {
    updatePref: function PrefHandler_updatePref(element)
    {
        switch (element.localName)
        {
            case "checkbox":
                element.checked = Services.prefs.getBoolPref(
                    element.getAttribute("preference"),
                    false
                );
                break;
            case "radiogroup":
                element.value = Services.prefs.getIntPref(
                    element.getAttribute("preference"),
                    0
                );
                break;
            case "menulist":
				if (element.getAttribute("type") == "string") {
					element.value = PrefUtils.tryGetStringPref(element.getAttribute("preference"));
				} 
				else {
					element.value = Services.prefs.getIntPref(
						element.getAttribute("preference"),
						0
					);
				}
                break;
            case "echelon-menulist":
                if (element.getAttribute("type") == "string") {
                    element.setAttribute("value", PrefUtils.tryGetStringPref(element.getAttribute("preference")));
                    element.setValue(element.getAttribute("value"));
                } 
                else {
                    element.value = Services.prefs.getIntPref(
                        element.getAttribute("preference"),
                        0
                    );
                }
                break;
            case "input":
                switch (element.type)
                {
                    case "number":
                        element.value = Services.prefs.getIntPref(
                            element.getAttribute("preference"),
                            0
                        );
                        break;
                    case "color":
                        element.value = PrefUtils.tryGetStringPref(element.getAttribute("preference"));
                        break;
                }
                break;
        }
    },

 
handleEvent: function PrefHandler_handleEvent(event)
{
    switch (event.type)
    {
        case "input":
        {
            let pref = event.target;
            switch (pref.type)
            {
                case "number":
                    if (pref.value && Number.isInteger(Number(pref.value)))
                    {
                        pref.removeAttribute("invalid");
                        Services.prefs.setIntPref(
                            pref.getAttribute("preference"),
                            Number(pref.value)
                        );
                    }
                    else
                    {
                        pref.setAttribute("invalid", "");
                    }
                    break;
                case "color":
                    Services.prefs.setStringPref(pref.getAttribute("preference"), pref.value);
                    break;
            }
            break;
        }

        case "command":
        {
            let checkbox = event.target.closest?.("checkbox[preference]");
            if (checkbox)
            {
                Services.prefs.setBoolPref(
                    checkbox.getAttribute("preference"),
                    checkbox.checked
                );
                break;
            }

            let owner = event.target.closest?.("radiogroup[preference], menulist[preference]");
            if (!owner) break;

            let name = owner.getAttribute("preference");
            if (owner.getAttribute("type") == "string")
            {
                Services.prefs.setStringPref(name, owner.value);
            }
            else
            {
                let n = Number(owner.value);
                if (!Number.isNaN(n)) Services.prefs.setIntPref(name, n);
            }
            break;
        }

        case "echelon-menulist-command":
            Services.prefs.setStringPref(
                event.target.parentElement.parentElement.parentElement.getAttribute("preference"),
                event.target.parentElement.parentElement.parentElement.getAttribute("value")
            );
            break;
    }
},

    observe: function PrefHandler_observe(subject, topic, data)
    {
        if (topic == "nsPref:changed")
        {
            let pref = document.querySelector(`[preference="${data}"]`);
            pref && this.updatePref(pref);
        }
    },

    init: function PrefHandler_init()
    {
        for (const pref of document.querySelectorAll("[preference]"))
        {
            this.updatePref(pref);
        }
        PrefUtils.observe(window, null, this);
        document.addEventListener("input", this);
        document.addEventListener("command", this);
        document.addEventListener("updateRadioGroup", this);

        document.querySelectorAll(".menulist").forEach(menulist => {
            let items = menulist.querySelectorAll(".item");
            
            items.forEach(item => {
                item.addEventListener("echelon-menulist-command", this);
            });
        });
    }
};

gPrefHandler.init();

// stolen from echelon_themes until i add import support on that script
class ThemeUtils
{
    static stylePreset = {
		0: { // Firefox 4
			"version": "4",
            "name": "Firefox 4",
            "year": "2011",
		},
		1: { // Firefox 5
			"version": "5",
            "name": "Firefox 5",
            "year": "2011",
		},
		2: { // Firefox 6
			"version": "6",
            "name": "Firefox 6",
            "year": "2011",
		},
		3: { // Firefox 8
			"version": "8",
            "name": "Firefox 8",
            "year": "2011",
		},
		4: { // Firefox 10
			"version": "10",
            "name": "Firefox 10",
            "year": "2012",
		},
        5: { // Firefox 14
			"version": "14",
            "name": "Firefox 14",
            "year": "2012",
		},
        6: { // Firefox 28
			"version": "28",
            "name": "Firefox 28",
            "year": "2014",
		},
        7: { // Firefox 29
			"version": "29",
            "name": "Firefox 29",
            "year": "2014",
		},
        8: { // Firefox 56
			"version": "56",
            "name": "Firefox 56",
            "year": "2017",
		}
	};

    static styleHomepage = {
		0: { // Firefox 4-7
            "version": "4",
            "name": "Firefox 4",
            "year": "2011",
		},
        1: { // Firefox 10-12
            "version": "8",
            "name": "Firefox 8",
            "year": "2011",
		},
        2: { // Firefox 13-22
            "version": "14",
            "name": "Firefox 14",
            "year": "2012",
		},
        3: { // Firefox 23-30
            "version": "28",
            "name": "Firefox 28",
            "year": "2014",
		},
        4: { // Firefox 23-30
            "version": "56",
            "name": "Firefox 56",
            "year": "2017",
		},
        5: { // Firefox 57 (Activity Stream)
            "version": "57",
            "name": "Firefox 57",
            "year": "2017",
		},
	};
}

let presetContainer = document.getElementById("preset-container");
let presetCard = null;

function buildPresetCards() {
    // clear pre-build cards
    presetContainer.innerHTML = "";

    for (const i of Object.keys(ThemeUtils.stylePreset)) {
        let platform = PrefUtils.tryGetStringPref("Echelon.Appearance.systemStyle") || "win";

        presetCard = `
            <vbox class="card">
                <radio value="${i}" class="card-content">
                    <div class="checked" />
                    <div class="year">${ThemeUtils.stylePreset[i].year}</div>
                    <image class="card-image" style="background-image: url('chrome://userchrome/content/pages/options/images/presets/${platform}/firefox-${ThemeUtils.stylePreset[i].version}.png');" flex="1" />
                    <div class="content">
                        <label value="${ThemeUtils.stylePreset[i].name}" flex="1" />
                    </div>
                </radio>
            </vbox> 
        `

        presetContainer.setAttribute("echelon-system-style", platform);
        presetContainer.appendChild(MozXULElement.parseXULToFragment(presetCard));
    }
}

const rebuildCards = {
	observe: function (subject, topic, data) {
		if (topic == "nsPref:changed")
			buildPresetCards();
	},
};
PrefUtils.observe(window, "Echelon.Appearance.systemStyle", rebuildCards);
document.addEventListener("DOMContentLoaded", buildPresetCards);

let homepageContainer = document.getElementById("homepage-container");

for (const i of Object.keys(ThemeUtils.styleHomepage)) {
    presetCard = `
        <vbox class="card">
            <radio value="${i}" class="card-content">
                <div class="checked" />
                <div class="year">${ThemeUtils.styleHomepage[i].year}</div>
                <image class="card-image" style="background-size: cover; background-position: center -10px; background-image: url('chrome://userchrome/content/pages/options/images/homepage/firefox-${ThemeUtils.styleHomepage[i].version}.png');" flex="1" />
                <div class="content">
                    <label value="${ThemeUtils.styleHomepage[i].name}" flex="1" />
                </div>
            </radio>
        </vbox> 
    `

    homepageContainer.appendChild(MozXULElement.parseXULToFragment(presetCard));
}

function disableAeroBlue() {
    let systemStyleList = document.querySelector("[preference='Echelon.Appearance.systemStyle']");
    let currentSystemStyle = systemStyleList.getAttribute("value");

    document.querySelector("[preference='Echelon.Appearance.Blue']").removeAttribute("disabled");

    if (currentSystemStyle == "winxp" || currentSystemStyle == "win8" || currentSystemStyle == "win10") {
        document.querySelector("[preference='Echelon.Appearance.Blue']").setAttribute("disabled", "true");
        Services.prefs.setBoolPref(
            document.querySelector("[preference='Echelon.Appearance.Blue']").getAttribute("preference"),
            true
        );
    }
}

function disableStyleExclusiveOptions() {
    for (const i of document.querySelectorAll("[echelon-style-disabled]")) {
        if (PrefUtils.tryGetIntPref("Echelon.Appearance.Style") >= i.getAttribute("echelon-style-disabled")) {
            i.setAttribute("disabled", "true");
        } else {
            i.removeAttribute("disabled");
        }
    }    
}

document.addEventListener("echelon-menulist-command", disableAeroBlue);
document.addEventListener("DOMContentLoaded", disableAeroBlue);

PrefUtils.observe(window, "Echelon.Appearance.Style", disableStyleExclusiveOptions);
document.addEventListener("DOMContentLoaded", disableStyleExclusiveOptions);
const ABOUT_CONTENT = {
    "Services.appinfo.name": () => Services.appinfo.name,
    "Services.appinfo.version": () => Services.appinfo.version,
    "Services.appinfo.defaultUpdateChannel": () => Services.appinfo.defaultUpdateChannel,
    "getWinVer()": () => getWinVer(),
    "getTrueWinVer()": () => getTrueWinVer(),
};
async function loadVersion() {
    let localEchelonJSON = await EchelonUpdateChecker.getBuildData("local");
    let updateAvailable = await EchelonUpdateChecker.checkForUpdate();
    let updateString = gOptionsBundle.getString("up_to_date");
    if (localEchelonJSON.channel == "nightly") {
        updateString = gOptionsBundle.getString("up_to_date_nightly");
    }
    let updateStatus = "up_to_date";

	document.querySelectorAll("#version").forEach(async identifier => {
        identifier.value = gOptionsBundle.getFormattedString("version_format", [localEchelonJSON.version]);
	})

    document.querySelectorAll("#version-short").forEach(async identifier => {
        identifier.value = localEchelonJSON.version;
	})

    document.querySelectorAll("#build").forEach(async identifier => {
        identifier.value = `${localEchelonJSON.build} (${localEchelonJSON.hash})`;
	})

    document.querySelectorAll("#channel").forEach(async identifier => {
        identifier.value = localEchelonJSON.channel;
	})

    document.querySelectorAll("#branch").forEach(async identifier => {
        identifier.value = localEchelonJSON.branch;
	})

    for (const aboutSection of document.querySelectorAll(".about-section-text[data-content]"))
    {
        const fn = ABOUT_CONTENT[aboutSection.dataset.content];
        aboutSection.value = fn ? fn() : "";
    }

    if (updateAvailable) {
        updateString = gOptionsBundle.getString("update_available");
        updateStatus = "available";
    }

    document.querySelector(".about-header-update").innerHTML = updateString;
    document.querySelector(".about-header-info").setAttribute("status", updateStatus);
}
document.addEventListener("DOMContentLoaded", loadVersion);

function getMainWindow() {
    return windowRoot?.ownerGlobal
        ?? window.browsingContext?.topChromeWindow
        ?? Services.wm.getMostRecentWindow("navigator:browser");
}

let windowRootDocument = getMainWindow().document.documentElement;

function setLWTbg() {
    let isLwt = windowRootDocument.hasAttribute("lwtheme");
    let isLwtImage = windowRootDocument.hasAttribute("lwtheme-image");

    document.documentElement.removeAttribute("lwtheme");
    document.documentElement.removeAttribute("lwtheme-image");
    document.documentElement.style.removeProperty("--lwt-accent-color");
    document.documentElement.style.removeProperty("--lwt-header-image");
    
    if (isLwt) {
        document.documentElement.setAttribute("lwtheme", "true");
        document.documentElement.style.setProperty(
            `--lwt-accent-color`,
            windowRootDocument.style.getPropertyValue("--lwt-accent-color")
        )
        document.documentElement.style.setProperty(
            `--lwt-text-color`,
            windowRootDocument.style.getPropertyValue("--lwt-text-color")
        )
        document.documentElement.style.setProperty(
            `--toolbar-field-focus-background-color`,
            windowRootDocument.style.getPropertyValue("--toolbar-field-focus-background-color")
        )

        if (isLwt && isLwtImage) {
            document.documentElement.setAttribute("lwtheme-image", "true");
            if (windowRootDocument.getAttribute("lwtheme-brighttext")) {
                document.documentElement.setAttribute("lwtheme-brighttext", "true");
            }

            let lwtImage = windowRootDocument.style.getPropertyValue("--lwt-header-image");
            let lwtImageUrl = lwtImage.replaceAll("\\", "");
            document.documentElement.style.setProperty(
                `--lwt-header-image`,
                lwtImageUrl
            );
        }
    }
}

function lwtOffsetObserver() {
    let browserElementObserver = new ResizeObserver(([entry]) => {
        document.documentElement.style.setProperty(
            "--lwt-header-image-offset",
            (entry.contentRect.height) + "px"
        );
    });

    browserElementObserver.observe(windowRootDocument.querySelector("#navigator-toolbox"));
}

const lwtOffsetObserverPrefs = {
	observe: function (subject, topic, data) {
		if (topic == "nsPref:changed") {
			setLWTbg();
		}
	},
};
document.addEventListener("DOMContentLoaded", setLWTbg);
PrefUtils.observe(window, "extensions.activeThemeID", lwtOffsetObserverPrefs);
document.addEventListener("DOMContentLoaded", lwtOffsetObserver);

function systemStyleMenuList() {
    let platform = AppConstants.platform;
    let defaultItem = document.querySelector(".menulist[preference='Echelon.Appearance.systemStyle'] #system-style-default");
    let vistaItem = document.querySelector(".menulist[preference='Echelon.Appearance.systemStyle'] #system-style-winvista");

    if (platform == "win") {
        defaultItem.setAttribute("value", "win");
    } 
    else if (platform == "linux") {
        defaultItem.setAttribute("value", "linux");

        vistaItem.setAttribute("value", "win");
        vistaItem.removeAttribute("hidden");
    }
}
document.addEventListener("DOMContentLoaded", systemStyleMenuList);

/*
 * Contributors list on the About page. "title", "text" and "role" (optional) are keys in
 * echelon-options.properties. Pictures are images/credits/<github>.png.
 */
const CREDITS = [
    {
        title: "credits_echelon",
        people: [
            { name: "Travis", github: "travy-patty", role: "credits_role_creator" },
            { name: "aubymori", github: "aubymori" },
        ],
    },
    {
        title: "credits_maintainers",
        people: [
            { name: "nt5.1", github: "nt5point1" },
            { name: "ImSwordQueen", github: "ImSwordQueen" },
        ],
    },
    {
        title: "credits_thanks",
        text: "credits_thanks_text",
    },
];

function createCreditsName(person) {
    const url = `https://github.com/${person.github}`;
    const el = document.createElementNS("http://www.w3.org/1999/xhtml", "a");
    el.className = "credits-person";
    el.textContent = person.name;
    el.href = url;
    el.addEventListener("click", event => {
        event.preventDefault();
        getMainWindow().openTrustedLinkIn(url, "tab");
    });
    return el;
}

function createCreditsRow(person) {
    const row = MozXULElement.parseXULToFragment(`
        <hbox class="about-section credits-row" align="center">
            <html:img class="credits-picture" alt="" />
            <vbox>
                <html:b class="about-section-header"></html:b>
                <label class="about-section-text" />
            </vbox>
        </hbox>
    `);
    row.querySelector(".credits-picture").src =
        `chrome://userchrome/content/pages/options/images/credits/${person.github}.png`;
    row.querySelector(".about-section-header").append(createCreditsName(person));
    const role = row.querySelector(".about-section-text");
    if (person.role) {
        role.value = gOptionsBundle.getString(person.role);
    }
    else {
        role.remove();
    }
    return row;
}

function buildCredits() {
    const container = document.getElementById("contributors");

    for (const group of CREDITS) {
        const section = MozXULElement.parseXULToFragment(`
            <vbox class="about-content-section">
                <stack class="about-content-header">
                    <hbox class="about-content-header-background">
                        <hbox class="about-content-header-background-left"></hbox>
                        <hbox class="about-content-header-background-middle" flex="1"></hbox>
                        <hbox class="about-content-header-background-right"></hbox>
                    </hbox>
                    <label class="about-content-header-text" />
                </stack>
                <vbox class="about-section-content"></vbox>
            </vbox>
        `);
        section.querySelector(".about-content-header-text").value = gOptionsBundle.getString(group.title);

        const content = section.querySelector(".about-section-content");
        if (group.people) {
            content.append(...group.people.map(createCreditsRow));
        }
        if (group.text) {
            const text = document.createElementNS("http://www.w3.org/1999/xhtml", "div");
            text.className = "about-section";
            text.textContent = gOptionsBundle.getString(group.text);
            content.append(text);
        }
        container.append(section);
    }
}

function showCredits(show) {
    const button = document.getElementById("view-credits");

    document.getElementById("contributors").hidden = !show;
    document.getElementById("browserInfo").hidden = show;
    button.setAttribute("aria-expanded", show);
    button.querySelector(".header-text").value = gOptionsBundle.getString(show ? "credits_hide" : "credits_view");
}

document.addEventListener("DOMContentLoaded", () => {
    const button = document.getElementById("view-credits");
    const toggle = () => showCredits(document.getElementById("contributors").hidden);

    buildCredits();
    showCredits(false);
    button.addEventListener("click", toggle);
    button.addEventListener("keydown", event => {
        if (event.key == "Enter" || event.key == " ") {
            event.preventDefault();
            toggle();
        }
    });
});
