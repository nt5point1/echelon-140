const { EchelonThemeManager } = ChromeUtils.importESModule("chrome://modules/content/EchelonThemeManager.sys.mjs");
const { PrefUtils } = ChromeUtils.importESModule("chrome://userscripts/content/echelon_utils.sys.mjs");
const { ToolbarLayoutManager } = ChromeUtils.importESModule("chrome://modules/content/ToolbarLayoutManager.sys.mjs");

let currentPage = 1; // Default to the first page
let pageStack = [];

let g_themeManager = new EchelonThemeManager;
g_themeManager.init(
    document.documentElement,
    {
        style: true
    }
);

/**
 * windowRoot.ownerGlobal is undefined on newer Firefox, so find the main
 * browser window some other way.
 */
function getMainWindow()
{
    return windowRoot?.ownerGlobal
        ?? window.browsingContext?.topChromeWindow
        ?? Services.wm.getMostRecentWindow("navigator:browser");
}

/**
 * Calls a function that echelon_wizard.uc.js defines on the main window.
 */
function callMain(name, ...args)
{
    const win = getMainWindow();
    const fn = win?.[name];
    if (typeof fn != "function")
    {
        console.error(`Echelon wizard: ${name} is not available on the main window`);
        return;
    }
    return fn.apply(win, args);
}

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
            case "menulist":
            {
                const name = element.getAttribute("preference");
                element.value = element.getAttribute("type") == "string"
                    ? Services.prefs.getStringPref(name, "")
                    : Services.prefs.getIntPref(name, 0);
                break;
            }
            case "input":
                switch (element.type)
                {
                    case "number":
                        element.value = Services.prefs.getIntPref(
                            element.getAttribute("preference"),
                            0
                        );
                        break;
                }
                break;
        }
    },

    handleEvent: function PrefHandler_handleEvent(event)
    {
        switch (event.type)
        {
            case "CheckboxStateChange":
                if (!event.target.hasAttribute("preference"))
                    break;
                Services.prefs.setBoolPref(
                    event.target.getAttribute("preference"),
                    event.target.checked
                );
                break;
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
                }
                break; // was missing: "input" used to fall through into "command"
            }
            case "command":
            {
                // Only react to commands from inside a radiogroup/menulist that has a pref.
                let owner = event.target.closest?.("radiogroup[preference], menulist[preference]");
                if (!owner)
                    break;

                let name = owner.getAttribute("preference");
                if (owner.getAttribute("type") == "string")
                {
                    Services.prefs.setStringPref(name, owner.value);
                }
                else
                {
                    let n = Number(owner.value);
                    if (!Number.isNaN(n))
                        Services.prefs.setIntPref(name, n);
                }
                break;
            }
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
        PrefUtils.observe(window, "Echelon.Appearance.", this);
        document.addEventListener("CheckboxStateChange", this);
        document.addEventListener("input", this);
        document.addEventListener("command", this);
        document.addEventListener("updateRadioGroup", this)
    }
};

function showPage(pageNumber, pushToStack = true) {
    var pageId = 'page' + pageNumber;
    var selectedPage = document.getElementById(pageId);

    if (selectedPage) {
        // Hide all pages
        var pages = document.querySelectorAll('.page');
        for (var i = 0; i < pages.length; i++) {
            pages[i].classList.add("hidden");
        }

        // Show the selected page
        if (pageNumber >= "2") {
            selectedPage.previousElementSibling.classList.add("last-page");
            selectedPage.setAttribute("animating", "true");
            selectedPage.previousElementSibling.setAttribute("animating", "true");
        }
        selectedPage.classList.remove("hidden");
        
        setTimeout(() => {
            selectedPage.removeAttribute("animating");
            if (pageNumber >= "2") {
                selectedPage.previousElementSibling.removeAttribute("animating");
                selectedPage.previousElementSibling.classList.remove("last-page");
            }
        }, 250);

        currentPage = pageNumber; // Update the currentPage variable

        document.querySelector(".wizard-progress-text b").textContent = currentPage;
        document.querySelector(".wizard-progress-bar").style.width = (100 / pages.length * currentPage) + "%";
        document.querySelector(".wizard-progress-text div").textContent = document.querySelectorAll(".page").length;

        document.documentElement.removeAttribute("finished");

        if (currentPage == document.querySelectorAll('.page').length) {
            document.documentElement.setAttribute("finished", "true");
        }

		if (pushToStack)
			pageStack.push(pageNumber);
    } else {
        console.error('Page not found: ' + pageId);
    }
}

/**
 * Go back based on the internal stack.
 */
function goBack()
{
	pageStack.pop();
	showPage(pageStack[pageStack.length - 1], false);
}

showPage(currentPage);

// stolen from echelon_themes until i add import support on that script
class ThemeUtils
{
    static stylePreset = {
		0: { // Firefox 4
			"version": "4",
            "name": "Firefox 4",
            "year": "2011",
            "preset": "0",
		},
		1: { // Firefox 10
			"version": "10",
            "name": "Firefox 10",
            "year": "2012",
            "preset": "4",
		},
        2: { // Firefox 14
			"version": "14",
            "name": "Firefox 14",
            "year": "2012",
            "preset": "5",
		},
        3: { // Firefox 29
			"version": "29",
            "name": "Firefox 29",
            "year": "2014",
            "preset": "7",
		}
	};
    static sysStylePreset = {
        // value       - system style value that will be set
        // name        - display name on the wizard
        // platform    - platforms that the card will be shown in
        // defaultTheme - enable the blue style theme
        // visibleOnly - "both" to show on both Strata & Australis
        //               "strata" to show on only on Strata
        //               "australis" to show only on Australis
        0: { // Windows XP
            "value": "winxp",
            "name": "Windows XP",
            "platform": ["win"],
            "defaultTheme": true,
            "visibleOnly": "both"
        },
        1: { // Windows 7
            "value": "win",
            "name": "Windows 7",
            "platform": ["win"],
            "defaultTheme": true,
            "visibleOnly": "both"
        },
        2: { // Windows 8
            "value": "win8",
            "name": "Windows 8",
            "platform": ["win"],
            "defaultTheme": true,
            "visibleOnly": "australis"
        },
        3: { // Windows 10
            "value": "win10",
            "name": "Windows 10",
            "platform": ["win"],
            "defaultTheme": true,
            "visibleOnly": "australis"
        },
    };
}

let presetContainer = document.getElementById("preset-container");
let presetCard = null;

for (const i of Object.keys(ThemeUtils.stylePreset)) {
    presetCard = `
        <vbox class="card">
            <radio value="${ThemeUtils.stylePreset[i].preset}" class="card-content">
                <div class="year">${ThemeUtils.stylePreset[i].year}</div>
                <image class="card-image" style="background-image: url('chrome://userchrome/content/pages/options/images/presets/win/firefox-${ThemeUtils.stylePreset[i].version}.png');" flex="1" />
                <div class="content">
                    <label value="${ThemeUtils.stylePreset[i].name}" flex="1" />
                </div>
            </radio>
        </vbox> 
    `

    presetContainer.appendChild(MozXULElement.parseXULToFragment(presetCard));

    document.querySelectorAll("#preset-container .card")[i].addEventListener("click",  function () {
        PrefUtils.trySetIntPref("Echelon.Appearance.Preset", Number(ThemeUtils.stylePreset[i].preset));
        showPage(2);
    });
}

let homepageContainer = document.getElementById("system-style-container");

for (const i of Object.keys(ThemeUtils.sysStylePreset)) {
    presetCard = `
        <vbox class="card ${ThemeUtils.sysStylePreset[i].value}">
            <radio value="${ThemeUtils.sysStylePreset[i].value}" class="card-content">
                <image class="card-image" flex="1" />
                <div class="content">
                    <label value="${ThemeUtils.sysStylePreset[i].name}" flex="1" />
                </div>
            </radio>
        </vbox> 
    `

    homepageContainer.appendChild(MozXULElement.parseXULToFragment(presetCard));

    homepageContainer.querySelectorAll(".card")[i].addEventListener("click",  function () {
        PrefUtils.trySetStringPref("Echelon.Appearance.systemStyle", ThemeUtils.sysStylePreset[i].value);
        PrefUtils.trySetBoolPref("Echelon.Appearance.Blue", ThemeUtils.sysStylePreset[i].defaultTheme);
        showPage(3);
    });

    if (ThemeUtils.sysStylePreset[i].visibleOnly.includes("australis")) {
        document.querySelectorAll("#system-style-container .card")[i].setAttribute("australisonly", "true");
    }
}

gPrefHandler.init();

// On the last page, as in Echelon 1
document.querySelector("#page3 .page-content").appendChild(MozXULElement.parseXULToFragment(`
    <checkbox id="reset-layout" label="Refresh toolbox layout (recommended)" checked="true" />
`));

document.querySelector(".echelon-wizard-titlebar-close").addEventListener("click",  function () {
    callMain("resetEchelonWizard");
});

document.querySelector(".echelon-wizard-finish-button").addEventListener("click", function () {
    if (document.getElementById("reset-layout").checked)
    {
        try
        {
            ToolbarLayoutManager.applyDefaultLayout(getMainWindow());
        }
        catch (e)
        {
            // Not worth keeping the user stuck in the wizard
            console.error("Echelon wizard: could not refresh the toolbar layout", e);
        }
    }

    PrefUtils.trySetBoolPref("Echelon.parameter.isFirstRunFinished", true);
    callMain("hideEchelonWizard");
});