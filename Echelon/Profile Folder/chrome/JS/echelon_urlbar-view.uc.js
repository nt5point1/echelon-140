// ==UserScript==
// @name			Echelon :: URLbar Autocomplete
// @description 	Adds additional attributions for styling purposes
// @author			Travis
// @include			main
// ==/UserScript==

function setURLbarViewAttr() {
    const panel = gURLBar.view.panel;
    const root = document.documentElement;
    if (!gURLBar.hasAttribute("open") || !root.hasAttribute("echelon-style-7")) {
        return;
    }

    // Measure the anchor, not the popup: the popup already has a negative
    // margin and spans the window once open.
    const bounds = root.getBoundingClientRect();
    const input = gURLBar.querySelector(".urlbar-input-container").getBoundingClientRect();
    const toolbar = document.getElementById("nav-bar").getBoundingClientRect();
    const rtl = getComputedStyle(panel).direction == "rtl";
    const start = rect => rtl ? bounds.right - rect.right : rect.left - bounds.left;
    const offset = start(input);
    panel.style.setProperty("--urlbarView-width", `${bounds.width}px`);
    panel.style.setProperty("--urlbarView-offset", `${-offset}px`);
    panel.style.setProperty("--urlbarView-gap", `${toolbar.bottom - input.bottom}px`);

    // Don't indent all results when the field is far from the window edge.
    const icon = document.getElementById("identity-icon");
    if (icon && (offset <= 250 || offset <= bounds.width * 0.3)) {
        panel.style.setProperty("--site-icon-start", `${start(icon.getBoundingClientRect())}px`);
    } else {
        panel.style.removeProperty("--site-icon-start");
    }
}

waitForElement("#urlbar .search-panel-one-offs-header").then(nativeHeader => {
    let oneOffs = nativeHeader.parentElement;
    let engines = oneOffs.querySelector(".search-panel-one-offs");
    let container = engines.parentElement;
    let strings = Services.strings.createBundle("chrome://echelon/locale/properties/urlbar.properties");
    let header = MozXULElement.parseXULToFragment(`
        <hbox class="search-panel-header search-panel-current-input search-panel-custom-echelon">
            <label/>
            <label class="search-panel-input-value" crop="end"/>
            <label/>
        </hbox>
    `).firstElementChild;
    nativeHeader.setAttribute("hidden", "true");
    nativeHeader.after(header);
    let [before, value, after] = header.children;

    function updateHeader(button) {
        let engine = button?.engine;
        let query = gBrowser.userTypedValue;
        before.value = engine ? strings.GetStringFromName("oneoffheader.beforeengine").trimEnd() + " " :
            query ? strings.GetStringFromName("oneoffheader.before") + " " :
            strings.GetStringFromName("oneoffheader.search");
        value.value = engine?.name || query || "";
        after.value = !engine && query ? " " + strings.GetStringFromName("oneoffheader.after") : "";
    }

    function updateSelection() {
        updateHeader(oneOffs.querySelector("button:hover") || engines.querySelector("[selected]"));
    }

    oneOffs.addEventListener("mouseover", updateSelection);
    oneOffs.addEventListener("mouseout", updateSelection);
    gURLBar.view.oneOffSearchButtons.addEventListener("SelectedOneOffButtonChanged", updateSelection);
    gURLBar.inputField.addEventListener("input", updateSelection);
    new MutationObserver(updateSelection).observe(gURLBar, { attributes: true, attributeFilter: ["open"] });
    updateSelection();

    // Firefox 56 search.xml rounded each column down and put the spare
    // pixels before the settings button on a partially filled single row.
    let width;
    function layoutButtons() {
        if (!width) return;
        let columns = Math.max(1, Math.floor((width + 1) / 49));
        let buttonWidth = Math.floor(width / columns);
        let count = engines.childElementCount + 1;
        container.style.setProperty("--one-off-width", buttonWidth + "px");
        container.style.setProperty("--one-off-columns", columns);
        container.toggleAttribute("single-partial-row", count < columns);
        container.toggleAttribute("has-empty-slots", count % columns != 0);
        for (let i = 0; i < engines.childElementCount; i++) {
            engines.children[i].classList.toggle("last-of-row", (i + 1) % columns == 0);
        }
    }
    new ResizeObserver(([entry]) => {
        width = Math.round(entry.contentRect.width) - (Number.isInteger(devicePixelRatio) ? 0 : 1);
        layoutButtons();
    }).observe(container);
    new MutationObserver(layoutButtons).observe(engines, { childList: true });
});

waitForElement("#urlbar").then(e => {
    const observer = new MutationObserver(setURLbarViewAttr);
    window.addEventListener("resize", setURLbarViewAttr);
    observer.observe(e, { attributes: true, attributeFilter: ["open"] });
});