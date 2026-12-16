// ==UserScript==
// @name			Echelon :: Bookmarks Menu
// @description 	Restores the old bookmarks menu button.
// @author			Travis
// @include			main
// ==/UserScript==

{
    var { waitForElement } = ChromeUtils.importESModule("chrome://userscripts/content/echelon_utils.sys.mjs");
    waitForElement = waitForElement.bind(window);

    const BMB_ID = "bookmarks-menu-button";

    /**
     * Applies the old-style split bookmarks button. Safe to call repeatedly:
     * every step checks the current state first, so it can also be used to
     * repair the button if Firefox re-renders it.
     */
    function customizeBookmarksButton(e)
    {
        if (!e)
            return;

        let ours = e.querySelector(":scope > .toolbarbutton-menubutton-button");

        // Remove Firefox's own icon and label (but never ours, and never anything in the popup).
        e.querySelectorAll(".toolbarbutton-icon, .toolbarbutton-text").forEach(n => {
            if (n.closest("menupopup") || (ours && ours.contains(n)))
                return;
            n.remove();
        });

        e.classList.add("unified", "echelon-unified-bookmarks-menu-button");

        if (!ours || !e.querySelector(":scope > #bookmarks-menu-button-dropmarker"))
        {
            // Start clean so re-applying never duplicates our pieces.
            e.querySelectorAll(":scope > .toolbarbutton-menubutton-button, :scope > #bookmarks-menu-button-dropmarker")
                .forEach(n => n.remove());

            let fragment = MozXULElement.parseXULToFragment(
            `
                <toolbarbutton class="box-inherit toolbarbutton-1 toolbarbutton-menubutton-button" label="Bookmarks" flex="1" allowevents="1" tooltiptext="Bookmark this page"></toolbarbutton>
                <dropmarker id="bookmarks-menu-button-dropmarker" type="menu-button" class="toolbarbutton-1 toolbarbutton-menubutton-dropmarker" anonid="dropmarker" label="Bookmarks">
                    <image class="dropmarker-icon" />
                </dropmarker>
            `);

            fragment.querySelector(".toolbarbutton-menubutton-button")
                .addEventListener("click", () => BookmarkingUI._echelonBookmarkButton());

            fragment.querySelector("#bookmarks-menu-button-dropmarker")
                .addEventListener("click", () => {
                    let menupopup = e.querySelector("#BMB_bookmarksPopup");
                    if (!menupopup)
                        return;

                    // for some reason i cant fix the positioning of the panel, so were doing it the hacky way
                    let content = menupopup.shadowRoot?.querySelector(".panel-arrowcontent");
                    if (content)
                    {
                        let offset = parseInt(getComputedStyle(content).margin.slice(0, -2)) || 0;
                        menupopup.style.removeProperty("margin-right");
                        menupopup.setAttribute("position", "bottomleft topright");
                        menupopup.style.marginRight = `-${e.clientWidth + offset}px`;
                        menupopup.shadowRoot.querySelector(".panel-arrowbox")?.setAttribute("pack", "end");
                    }
                    e.openMenu(menupopup);
                });

            e.append(fragment);
        }

        // Observers are set up once per node, not once per application.
        if (!e.__echelonOpenObserver)
        {
            e.__echelonOpenObserver = new MutationObserver(() => {
                let dropmarker = e.querySelector("dropmarker");
                if (!dropmarker)
                    return;
                dropmarker.removeAttribute("open");
                if (e.open == true && StarUI.panel.state == "closed")
                    dropmarker.setAttribute("open", "true");
            });
            e.__echelonOpenObserver.observe(e, { attributes: true, attributeFilter: ["open"] });
        }

        // If Firefox wipes or re-renders the button's children, put our changes back.
        if (!e.__echelonHealObserver)
        {
            e.__echelonHealObserver = new MutationObserver(() => customizeBookmarksButton(e));
            e.__echelonHealObserver.observe(e, { childList: true });
        }
    }

    waitForElement("#" + BMB_ID, document, 60000).then(customizeBookmarksButton);

    // Re-apply when the button is moved or the node is replaced.
    window.addEventListener("aftercustomization", () =>
        customizeBookmarksButton(document.getElementById(BMB_ID)));

    const bmbCuiListener = {
        onWidgetAfterDOMChange(aNode)
        {
            // ownerDocument rather than ownerGlobal; the latter can be undefined here.
            if (aNode.id == BMB_ID && aNode.ownerDocument == document)
                customizeBookmarksButton(aNode);
        },
    };
    CustomizableUI.addListener(bmbCuiListener);
    window.addEventListener("unload", () => CustomizableUI.removeListener(bmbCuiListener), { once: true });

    Object.defineProperty(BookmarkingUI, "anchor", {
        get: function()
        {
            if (PrefUtils.tryGetIntPref("Echelon.Appearance.Style") >= ECHELON_LAYOUT_AUSTRALIS)
                return this.star;
            return BrowserPageActions.panelAnchorNodeForAction(PageActions.actionForID(PageActions.ACTION_ID_BOOKMARK));
        }
    });

    Object.defineProperty(BookmarkingUI, "star", {
        get: function()
        {
            if (PrefUtils.tryGetIntPref("Echelon.Appearance.Style") >= ECHELON_LAYOUT_AUSTRALIS)
                return CustomizableUI.getWidget(this.BOOKMARK_BUTTON_ID).forWindow(window).node;
            return document.getElementById(this.STAR_ID);
        }
    });

    // The active star moves between the URL bar and the bookmarks widget.
    PrefUtils.observe(window, "Echelon.Appearance.Style", () => BookmarkingUI._updateStar());

    Object.defineProperty(BookmarkingUI, "notifier", {
        get: function()
        {
            return (
                this._notifier ||
                (this._notifier = document.getElementById(
                    "bookmarked-notification-anchor"
                ))
            );
        }
    });

    Object.defineProperty(BookmarkingUI, "dropmarkerNotifier", {
        get: function()
        {
            return (
                this._dropmarkerNotifier ||
                (this._dropmarkerNotifier = document.getElementById(
                    "bookmarked-notification-dropmarker-anchor"
                ))
            );
        }
    });

    BookmarkingUI._echelonBookmarkButton = function BUI_echelonBookmarkButton()
    {
        let isBookmarked = this._itemGuids.size > 0;
            
        if (!this._pendingUpdate) {
            if (!isBookmarked) {
                this._showBookmarkedNotification();
            }
        }
        PlacesCommandHook.bookmarkPage();
    }

    BookmarkingUI._showBookmarkedNotification = function BUI_showBookmarkedNotification()
    {
        function getCenteringTransformForRects(rectToPosition, referenceRect) {
            let topDiff = referenceRect.top - rectToPosition.top;
            let leftDiff = referenceRect.left - rectToPosition.left;
            let heightDiff = referenceRect.height - rectToPosition.height;
            let widthDiff = referenceRect.width - rectToPosition.width;
            return [(leftDiff + .5 * widthDiff) + "px", (topDiff + .5 * heightDiff) + "px"];
        }

        if (this._notificationTimeout) {
            clearTimeout(this._notificationTimeout);
        }

        if (this.notifier.style.transform == '') {
            // Get all the relevant nodes and computed style objects
            let widgetGroup = document.getElementById("bookmarks-menu-button");
            let dropmarker = widgetGroup.querySelector("dropmarker");
            let dropmarkerIcon = dropmarker.querySelector(".dropmarker-icon");
            let dropmarkerStyle = getComputedStyle(dropmarkerIcon);

            // Check for RTL and get bounds
            let isRTL = getComputedStyle(this.button).direction == "rtl";
            let buttonRect = this.button.getBoundingClientRect();
            let notifierRect = this.notifier.getBoundingClientRect();
            let dropmarkerRect = dropmarkerIcon.getBoundingClientRect();
            let dropmarkerNotifierRect = this.dropmarkerNotifier.getBoundingClientRect();

            // Compute, but do not set, transform for star icon
            let [translateX, translateY] = getCenteringTransformForRects(notifierRect, buttonRect);
            let starIconTransform = "translate(" + translateX + ", " + translateY + ")";
            if (isRTL) {
                starIconTransform += " scaleX(-1)";
            }

            // Compute, but do not set, transform for dropmarker
            [translateX, translateY] = getCenteringTransformForRects(dropmarkerNotifierRect, dropmarkerRect);
            let dropmarkerTransform = "translate(" + translateX + ", " + translateY + ")";

            // Do all layout invalidation in one go:
            this.notifier.style.transform = starIconTransform;
            this.dropmarkerNotifier.style.transform = dropmarkerTransform;

            let dropmarkerAnimationNode = this.dropmarkerNotifier.firstChild;
            dropmarkerAnimationNode.style.listStyleImage = dropmarkerStyle.listStyleImage;
        }

        let isInOverflowPanel = this.button.getAttribute("overflowedItem") == "true";
        if (!isInOverflowPanel) {
            this.notifier.setAttribute("notification", "finish");
            this.button.setAttribute("notification", "finish");
            this.dropmarkerNotifier.setAttribute("notification", "finish");
        }

        this._notificationTimeout = setTimeout(() => {
            this.notifier.removeAttribute("notification");
            this.dropmarkerNotifier.removeAttribute("notification");
            this.button.removeAttribute("notification");

            this.dropmarkerNotifier.style.transform = '';
            this.notifier.style.transform = '';
        }, 1000);
    };

    /**
     * Swaps the new-style edit bookmark panel header for the old one.
     * Safe to call more than once for the same panel.
     */
    function customizeEditBookmarkPanel(panel)
    {
        if (!panel || panel.__echelonCustomized)
            return;
        panel.__echelonCustomized = true;

        let editBookmarkPanelHeader = panel.querySelector(".panel-header");
        let editBookmarkPanelContent = panel.querySelector("#editBookmarkPanelContent");
        let oldPanelHeader = MozXULElement.parseXULToFragment(
        `
            <box id="editBookmarkPanelHeader" align="center">
                <vbox align="center">
                    <image id="editBookmarkPanelStarIcon"/>
                </vbox>
                <vbox>
                    <label id="editBookmarkPanelTitle" value=""/>
                    <description id="editBookmarkPanelDescription"/>
                    <hbox>
                        <button id="editBookmarkPanelRemoveButton" class="editBookmarkPanelHeaderButton" accesskey="R" label=""/>
                    </hbox>
                </vbox>
            </box>
        `);

        // Wire it up before inserting; a fragment is empty once it's appended.
        oldPanelHeader.querySelector("#editBookmarkPanelRemoveButton")
            .addEventListener("command", () => StarUI.removeBookmarkButtonCommand());

        // On the first open Firefox has already set these on the elements we're replacing.
        for (const id of ["editBookmarkPanelTitle", "editBookmarkPanelRemoveButton"])
        {
            const l10n = panel.querySelector("#" + id)?.dataset;
            if (l10n?.l10nId)
                document.l10n.setAttributes(oldPanelHeader.querySelector("#" + id), l10n.l10nId, JSON.parse(l10n.l10nArgs || "null"));
        }

        if (editBookmarkPanelHeader && editBookmarkPanelContent)
        {
            editBookmarkPanelHeader.remove();
            panel.querySelector("#editBookmarkHeaderSeparator")?.remove();
            editBookmarkPanelContent.insertBefore(oldPanelHeader, editBookmarkPanelContent.firstChild);
        }

        for (const elem of panel.querySelectorAll("menulist"))
        {
            elem.setAttribute("native", "true");
        }

        waitForElement(".panel-footer #editBookmarkPanelRemoveButton", document, 30000).then(e => {
            if (!e)
                return;

            let cancelButton = window.MozXULElement.parseXULToFragment(`
                <button id="editBookmarkPanelCancelButton" class="footer-button" data-l10n-id="bookmark-panel-cancel-button" slot="primary" label="Cancel"></button>
            `);
            cancelButton.querySelector("#editBookmarkPanelCancelButton")
                .addEventListener("click", () => panel.hidePopup());
            e.replaceWith(cancelButton);
        });
    }

    let mainPopupSet = document.getElementById("mainPopupSet");
    if (mainPopupSet)
    {
        let bookmarkedAnimationContainer = MozXULElement.parseXULToFragment(
        `
        <hbox id="bookmarked-notification-container" mousethrough="always">
            <vbox id="bookmarked-notification-anchor">
                <vbox id="bookmarked-notification" />
            </vbox>
            <vbox id="bookmarked-notification-dropmarker-anchor">
                <image id="bookmarked-notification-dropmarker-icon" />
            </vbox>
        </hbox>
        `);
        mainPopupSet.append(bookmarkedAnimationContainer);
    }

    waitForElement("#editBookmarkPanel", document, 30000).then(customizeEditBookmarkPanel);

    // Fallback: if the panel wasn't there yet (or gets rebuilt), customize it on first open.
    document.addEventListener("popupshowing", (e) => {
        if (e.target.id == "editBookmarkPanel")
            customizeEditBookmarkPanel(e.target);

        // The arrow bookmarks popups don't pass their height limit down to the list inside,
        // so long lists ran off the screen instead of scrolling.
        let container = e.target.localName == "menupopup" &&
            e.target.shadowRoot?.querySelector(".panel-arrowcontainer");
        if (container)
        {
            container.style.maxHeight = "100%";
            container.querySelector(".panel-arrowcontent").style.minHeight = "0";
        }
    }, true);
}