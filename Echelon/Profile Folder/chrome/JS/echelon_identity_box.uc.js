// ==UserScript==
// @name			Echelon :: Identity Box
// @description 	Restores the old identity box HTML
// @author			aubymori
// @include			main
// ==/UserScript==

let strings = Services.strings.createBundle("chrome://echelon/locale/properties/urlbar.properties");
let lang = Services.locale.requestedLocale;

{
    const IDENTITY_BOX_HTML = `
    <!-- Security Section -->
    <hbox id="identity-popup-security" class="identity-popup-section">
    <image id="identity-popup-icon"/>
    <vbox class="identity-popup-security-content" flex="1">

        <label when-connection="chrome" id="identity-popup-brandName" class="identity-popup-label" value=""/>

        <label when-connection="chrome" id="identity-popup-chromeLabel" class="identity-popup-label"></label>

        <label when-connection="secure secure-ev" id="identity-popup-connectedToLabel" class="identity-popup-label" value=""/>

        <label when-connection="not-secure" id="identity-popup-connectedToLabel2" class="identity-popup-label" value=""/>

        <label when-connection="secure secure-ev" id="identity-popup-content-host" class="identity-popup-description" value="" />

        <label when-connection="secure secure-ev" id="identity-popup-runByLabel" class="identity-popup-label" value=""/>

        <description when-connection="secure secure-ev" id="identity-popup-content-owner" class="identity-popup-description"></description>

        <description id="identity-popup-content-supplemental" class="identity-popup-description"></description>

        <description when-connection="secure secure-ev" id="identity-popup-content-verifier" class="identity-popup-description"></description>

        <hbox id="identity-popup-encryption" flex="1">
            <vbox>
                <image id="identity-popup-encryption-icon"/>
            </vbox>
            <description id="identity-popup-encryption-label" flex="1" class="identity-popup-description"></description>
        </hbox>




        <vbox class="identity-popup-security-connection" hidden="true">
            <hbox flex="1">
                <description class="identity-popup-connection-not-secure"
                            when-connection="not-secure secure-cert-user-overridden secure-custom-root cert-error-page https-only-error-page" data-l10n-id="identity-connection-not-secure"></description>
                <description class="identity-popup-connection-secure"
                            when-connection="secure secure-ev" data-l10n-id="identity-connection-secure"></description>
                <description when-connection="chrome" data-l10n-id="identity-connection-internal"></description>
                <description when-connection="file" data-l10n-id="identity-connection-file"></description>
                <description when-connection="extension" data-l10n-id="identity-extension-page"></description>
                <description class="identity-popup-connection-secure upgraded" when-httpsonlystatus="upgraded failed-sub"
                data-l10n-id="identity-https-only-connection-upgraded"></description>
            </hbox>
        </vbox>

        <vbox id="identity-popup-security-description" hidden="true">
            <description id="identity-popup-security-ev-content-owner"
                        when-connection="secure-ev"/>
            <description class="identity-popup-warning-box identity-popup-warning-gray"
                        when-mixedcontent="active-blocked" data-l10n-id="identity-active-blocked"></description>
            <description id="identity-popup-security-decription-custom-root"
                        class="identity-popup-warning-box identity-popup-warning-gray"
                        when-customroot="true" data-l10n-id="identity-custom-root"></description>
            <description class="identity-popup-warning-box identity-popup-warning-yellow"
                        when-mixedcontent="passive-loaded" data-l10n-id="identity-passive-loaded"></description>
            <description class="identity-popup-warning-box identity-popup-warning-yellow"
                        when-mixedcontent="active-loaded" data-l10n-id="identity-active-loaded"></description>
            <description class="identity-popup-warning-box identity-popup-warning-yellow"
                        when-ciphers="weak" data-l10n-id="identity-weak-encryption"></description>
        </vbox>

        <vbox id="identity-popup-security-httpsonlymode" when-httpsonlystatus="exception upgraded failed-top failed-sub" hidden="true">
            <label flex="1" data-l10n-id="identity-https-only-label"></label>
            <div>
                <menulist id="identity-popup-security-httpsonlymode-menulist"
                oncommand="gIdentityHandler.changeHttpsOnlyPermission();" sizetopopup="none">
                <menupopup>
                    <menuitem value="0" data-l10n-id="identity-https-only-dropdown-on" />
                    <menuitem value="1" data-l10n-id="identity-https-only-dropdown-off" />
                    <menuitem value="2" id="identity-popup-security-menulist-tempitem"
                    data-l10n-id="identity-https-only-dropdown-off-temporarily" />
                </menupopup>
                </menulist>
            </div>
            <vbox id="identity-popup-security-httpsonlymode-info">
                <description when-httpsonlystatus="exception" flex="1" data-l10n-id="identity-https-only-info-turn-on2">
                </description>
                <description when-httpsonlystatus="failed-sub" flex="1" data-l10n-id="identity-https-only-info-turn-off2">
                </description>
                <description when-httpsonlystatus="failed-top" flex="1" data-l10n-id="identity-https-only-info-no-upgrade">
                </description>
            </vbox>
        </vbox>

    </vbox>
    <button id="identity-popup-security-button"
            class="identity-popup-expander"
            when-connection="not-secure secure secure-ev secure-cert-user-overridden cert-error-page https-only-error-page"
            oncommand="gIdentityHandler.showSecuritySubView();" hidden="true"/>
    </hbox>
    `;

    const IDENTITY_BOX_FOOTER = `
        <hbox id="echelon-identity-footer" align="center">
            <button id="identity-popup-help-icon" tooltiptext="How do I tell if my connection to a website is secure?"></button>
            <spacer flex="1" />
            <button id="identity-popup-more-info-echelon" data-l10n-id="identity-more-info-link-text"></button>
        </hbox>
    `;

        var { waitForElement, BrandUtils } = ChromeUtils.importESModule("chrome://userscripts/content/echelon_utils.sys.mjs");
    waitForElement = waitForElement.bind(window);

    function updateProtocal() {
        let mainView = document.querySelector("#identity-popup-mainView");
        if (!mainView || !mainView.__echelonIdentity)
            return;   // our markup isn't installed yet

        const $ = (id) => mainView.querySelector("#" + id);

        if (lang != Services.locale.requestedLocale)
        {
            lang = Services.locale.requestedLocale;
            strings = Services.strings.createBundle("chrome://echelon/locale/properties/urlbar.properties");
        }

        let encryptionLabel = "";
        let supplemental = "";

        if (gIdentityHandler._uriHasHost)
        {
            encryptionLabel = strings.GetStringFromName("identity.unencrypted");
            $("identity-popup-content-host").setAttribute("value", gIdentityHandler.getHostForDisplay());
            $("identity-popup-connectedToLabel2").setAttribute("value", strings.GetStringFromName("identity.unverifiedsite2"));

            if (gIdentityHandler._isSecureConnection)
            {
                encryptionLabel = strings.GetStringFromName("identity.encrypted2");
                $("identity-popup-connectedToLabel").setAttribute("value", strings.GetStringFromName("identity.connectedTo"));
                $("identity-popup-runByLabel").setAttribute("value", strings.GetStringFromName("identity.runBy"));
                $("identity-popup-content-owner").setAttribute("value", strings.GetStringFromName("identity.unknown"));
                $("identity-popup-content-verifier").setAttribute("value", gIdentityHandler._identityIcon.tooltipText);
            }

            if (gIdentityHandler._isEV)
            {
                let iData = gIdentityHandler.getIdentityData();
                $("identity-popup-content-owner").setAttribute("value", iData.subjectOrg);
                supplemental = [iData.city, [iData.state, iData.country].filter(Boolean).join(", ")]
                    .filter(Boolean).join("\n");
            }
        }

        // Firefox's own pages only show the brand name and the "secure page" text.
        let isChrome = !!gIdentityHandler._isSecureInternalUI;
        $("identity-popup-encryption").hidden = isChrome;
        $("echelon-identity-footer").hidden = isChrome;

        if (gIdentityHandler._isSecureInternalUI)
        {
            $("identity-popup-brandName").setAttribute("value", BrandUtils.getBrandingKey("brandShortName"));
            $("identity-popup-chromeLabel").textContent =
                strings.formatStringFromName("identity.chrome", [BrandUtils.getBrandingKey("brandFullName")]);
        }

        $("identity-popup-content-supplemental").textContent = supplemental;
        $("identity-popup-encryption-label").textContent = encryptionLabel;
    }

    function customizeIdentityPanel(panel)
    {
        let mainView = panel?.id == "identity-popup-mainView"
            ? panel
            : panel?.querySelector?.("#identity-popup-mainView");
        if (!mainView || mainView.__echelonIdentity)
            return;

        let body = mainView.querySelector(".panel-subview-body");
        if (!body)
            return;
        mainView.__echelonIdentity = true;

        let box = MozXULElement.parseXULToFragment(IDENTITY_BOX_HTML);
        let ref = mainView.querySelector("#identity-popup-clear-sitedata-footer");
        // Not inside Firefox's footer: that one is hidden on sites without cookies or data.
        let footer = MozXULElement.parseXULToFragment(IDENTITY_BOX_FOOTER);

        // Keep Firefox's own elements (hidden) so its code can still look them up by id.
        let holder = document.createXULElement("vbox");
        holder.id = "echelon-stock-identity-holder";
        holder.hidden = true;

        const stash = (nodes, replacement) => {
            for (const node of nodes)
            {
                if (node.nodeType != 1) continue;
                for (const el of [node, ...node.querySelectorAll("[id]")])
                {
                    if (el.id && replacement.querySelector("#" + CSS.escape(el.id)))
                        el.id = "echelon-stock-" + el.id;   // ours wins the id
                }
                holder.appendChild(node);
            }
        };

        stash([body], box);

        const bind = (root, selector, fn) =>
            root.querySelector(selector)?.addEventListener("command", fn);

        bind(box, "#identity-popup-security-httpsonlymode-menulist", () => gIdentityHandler.changeHttpsOnlyPermission());
        bind(box, "#identity-popup-security-button", () => gIdentityHandler.showSecuritySubView());

        bind(footer, "#identity-popup-help-icon", () => openHelpLink("secure-connection"));
        bind(footer, "#identity-popup-more-info-echelon", (e) => gIdentityHandler.handleMoreInfoClick(e));

        let parent = ref?.parentNode ?? mainView;
        parent.insertBefore(box, ref);
        parent.insertBefore(footer, ref);
        if (ref) stash([ref], document.createDocumentFragment());

        mainView.appendChild(holder);
        updateProtocal();
    }

    // Try early, in this window...
    waitForElement("#identity-popup-mainView", document, 60000).then(customizeIdentityPanel);

    // ...and again whenever the panel opens, in case it didn't exist yet or got rebuilt.
    // This also refreshes the text on every open, so it's current for the active tab.
    document.addEventListener("popupshowing", (e) => {
        if (e.target.id == "identity-popup")
        {
            customizeIdentityPanel(e.target);
            updateProtocal();
        }
    }, true);

    window.addEventListener("TabAttrModified", updateProtocal);
}