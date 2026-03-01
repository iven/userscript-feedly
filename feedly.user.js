// ==UserScript==
// @name         Feedly 纯净模式
// @namespace    http://tampermonkey.net/
// @version      1.2
// @description  去除 Feedly 中的干扰元素,优化阅读体验
// @author       You
// @match        https://feedly.com/*
// @grant        GM_addStyle
// @run-at       document-start
// ==/UserScript==

(function () {
  "use strict";

  // ==================== 常量定义 ====================

  const CONFIG = {
    LISTBOX_OBSERVER_TIMEOUT: 100,
  };

  const SELECTORS = {
    LEFTMENU_ITEM: ".LeftnavItem",
    LEFTNAV_SECTION: ".LeftnavSection",
    ARTICLE_TOOLBAR: '[aria-label="Article toolbar"]',
    KEEP_UNREAD_BUTTON: ".keep-unread-custom-button",
    SCROLL_CONTAINER: ".feedlyFrame--mark-read-on-scroll",
    TOP_HEADERS: ".FeedlyFrame__headers",
    TOP_HEADER_ACTIONS: ".TopHeaderBar__actions",
  };

  const HIDE_ELEMENTS = {
    sidebarItems: ["Today", "Create AI Feed", "Integrations & API", "Blog", "Learn & Get Support"],
    buttons: ["Upgrade"],
  };

  const KEEP_UNREAD_SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" class="icon__B4xp9 icon color--secondary__WX5GF fARySVGEaU01vV6_nWyo"><g fill="currentColor" fill-rule="nonzero"><path d="M15.429 8.5a6.071 6.071 0 0 1 .227 12.139l-.227.004h-4.286a.5.5 0 0 1-.09-.992l.09-.008h4.286a5.071 5.071 0 0 0 .22-10.138l-.22-.005H2.57a.5.5 0 0 1-.09-.992l.09-.008z"></path><path d="M6.504 4.358a.5.5 0 0 1 .765.638l-.058.07-3.933 3.93 3.933 3.934a.5.5 0 0 1 .058.637l-.058.07a.5.5 0 0 1-.638.058l-.07-.058L2.219 9.35a.5.5 0 0 1-.058-.638l.058-.07z"></path></g></svg>';

  // ==================== CSS 样式 ====================

  GM_addStyle(`
        /* 侧边栏 Feeds 区域占满剩余空间 */
        .LeftnavList__scrollable-area {
            display: flex !important;
            flex-direction: column !important;
        }

        .LeftnavList__scrollable-area > .LeftnavSection:nth-child(3) {
            flex: 1 !important;
            overflow-y: auto !important;
            display: flex !important;
            flex-direction: column !important;
        }

        /* 杂志视图 article 占满可用宽度 */
        .row:has(article.entry--magazine-with-checkbox) {
            margin-left: 0 !important;
            margin-right: 0 !important;
        }

        .row:has(article.entry--magazine-with-checkbox) .col-xl-9 {
            width: 100% !important;
            max-width: 100% !important;
            flex: 0 0 100% !important;
            padding-left: 0 !important;
            padding-right: 0 !important;
        }

        .row:has(article.entry--magazine-with-checkbox) .col-xl-3 {
            display: none !important;
        }

        article.entry--magazine-with-checkbox {
            width: 100% !important;
            max-width: 100% !important;
        }

        article.entry--magazine-with-checkbox .SelectedEntryScroller > div {
            max-width: 100% !important;
        }

        /* 默认隐藏顶栏,由 JS 根据滚动状态控制显示 */
        .FeedlyFrame__headers {
            display: none !important;
        }

        /* 滚动时显示顶栏 */
        .feedlyFrame--scrolled .FeedlyFrame__headers {
            display: block !important;
        }
    `);

  // ==================== 工具函数 ====================

  function isDropdownButton(btn) {
    return btn.getAttribute("role") === "combobox" && btn.getAttribute("aria-haspopup") === "listbox";
  }

  function hideListbox(listbox) {
    if (!listbox) return;
    listbox.style.setProperty("transition", "none", "important");
    listbox.style.setProperty("opacity", "0", "important");
    listbox.style.setProperty("visibility", "hidden", "important");
    listbox.style.setProperty("pointer-events", "auto", "important");
  }

  function clickKeepUnreadMenuItem(listbox) {
    if (!listbox) return;
    const menuItems = listbox.querySelectorAll('[role="menuitem"]');
    for (let item of menuItems) {
      if (item.textContent?.trim() === "Keep Unread") {
        item.click();
        break;
      }
    }
  }

  function findDropdownButton(container) {
    const buttons = Array.from(container.querySelectorAll("button"));
    for (let i = buttons.length - 1; i >= 0; i--) {
      const btn = buttons[i];
      if (isDropdownButton(btn) && !btn.classList.contains("keep-unread-custom-button")) {
        return btn;
      }
    }
    return null;
  }

  function findCopyButton(buttons) {
    for (let i = buttons.length - 1; i >= 0; i--) {
      const btn = buttons[i];
      if (!isDropdownButton(btn)) {
        return btn;
      }
    }
    return null;
  }

  function findRefreshButton() {
    const streamPage = document.querySelector(".StreamPage");
    if (!streamPage) return null;

    const headerSection = streamPage.children[0];
    if (!headerSection) return null;

    const buttons = Array.from(headerSection.querySelectorAll('button, [role="combobox"]'));
    if (buttons.length >= 2) {
      return buttons[buttons.length - 2];
    }

    return null;
  }

  // ==================== Keep Unread 按钮 ====================

  function createKeepUnreadClickHandler(articleToolbar) {
    return () => {
      const dropdownBtn = findDropdownButton(articleToolbar);
      if (!dropdownBtn) return;

      const menuId = dropdownBtn.getAttribute("aria-controls");
      let listbox = null;

      if (menuId) {
        listbox = document.getElementById(menuId);
        if (listbox) {
          hideListbox(listbox);
        }
      }

      const originalDisplay = dropdownBtn.style.display;
      dropdownBtn.style.display = "";
      dropdownBtn.click();

      const mutationObserver = new MutationObserver((_, observer) => {
        if (!listbox) {
          if (menuId) {
            listbox = document.getElementById(menuId);
          } else {
            const allListboxes = document.querySelectorAll('[role="listbox"]');
            listbox = allListboxes[allListboxes.length - 1];
          }
        }

        if (listbox) {
          hideListbox(listbox);
          clickKeepUnreadMenuItem(listbox);
          dropdownBtn.style.display = originalDisplay;
          observer.disconnect();
        }
      });

      mutationObserver.observe(document.body, {
        childList: true,
        subtree: true,
      });

      setTimeout(() => {
        mutationObserver.disconnect();
        if (listbox) {
          clickKeepUnreadMenuItem(listbox);
          dropdownBtn.style.display = originalDisplay;
        }
      }, CONFIG.LISTBOX_OBSERVER_TIMEOUT);
    };
  }

  function setupArticleToolbar(articleToolbar) {
    const buttons = Array.from(articleToolbar.querySelectorAll(`button:not(${SELECTORS.KEEP_UNREAD_BUTTON})`));
    const copyButton = findCopyButton(buttons);

    if (!copyButton) return;

    if (!articleToolbar.querySelector(SELECTORS.KEEP_UNREAD_BUTTON)) {
      const keepUnreadBtn = document.createElement("button");
      keepUnreadBtn.type = "button";
      keepUnreadBtn.className = copyButton.className + " keep-unread-custom-button";
      keepUnreadBtn.innerHTML = KEEP_UNREAD_SVG;
      keepUnreadBtn.title = "Keep Unread";
      keepUnreadBtn.onclick = createKeepUnreadClickHandler(articleToolbar);

      copyButton.parentElement.insertBefore(keepUnreadBtn, copyButton.nextSibling);
    }

    copyButton.style.display = "";
    buttons.forEach((btn) => {
      if (btn !== copyButton && !btn.classList.contains("keep-unread-custom-button")) {
        btn.style.display = "none";
      }
    });
  }

  // ==================== 隐藏元素 ====================

  function hideSimpleElements() {
    // 隐藏 Upgrade 按钮
    document.querySelectorAll("button").forEach((btn) => {
      const text = btn.textContent?.trim();
      if (HIDE_ELEMENTS.buttons.includes(text)) {
        btn.style.display = "none";
      }
    });

    // 隐藏 Boards 区块
    document.querySelectorAll('[aria-label*="Boards"]').forEach((el) => {
      const section = el.closest(SELECTORS.LEFTNAV_SECTION);
      if (section) {
        section.style.display = "none";
      }
    });

    // 隐藏侧边栏项目
    document.querySelectorAll(SELECTORS.LEFTMENU_ITEM).forEach((item) => {
      const text = item.textContent?.trim();
      if (HIDE_ELEMENTS.sidebarItems.includes(text)) {
        item.style.display = "none";
      }
    });

    // 隐藏顶部工具栏按钮
    document.querySelectorAll("button").forEach((btn) => {
      const ariaLabel = btn.getAttribute("aria-label") || "";
      const title = btn.getAttribute("title") || "";

      if (ariaLabel.includes("Ask AI") || title.includes("Newsletter")) {
        btn.style.display = "none";
      }
    });
  }

  function hideRecommendations() {
    document.querySelectorAll("h2").forEach((h2) => {
      if (h2.textContent?.trim() !== "You might also like") return;

      const row = h2.closest(".row");
      if (!row) return;

      const recommendCol = row.querySelector(".col-xl-3.col-xl-3-xlarge-only");
      if (recommendCol) {
        recommendCol.style.display = "none";
      }

      const mainCol = row.querySelector(".col-xl-9.col-xl-9-xlarge-only");
      if (mainCol) {
        mainCol.classList.remove("col-xl-9", "col-xl-9-xlarge-only");
        mainCol.classList.add("col-xl-12", "col-xl-12-xlarge-only");
      }
    });
  }

  // ==================== 顶栏优化 ====================

  function optimizeTopHeaderBar() {
    const topHeaderActions = document.querySelector(SELECTORS.TOP_HEADER_ACTIONS);
    if (!topHeaderActions) return;

    const buttons = Array.from(topHeaderActions.querySelectorAll("button"));
    const allHidden =
      buttons.length > 0 &&
      buttons.every((btn) => {
        return window.getComputedStyle(btn).display === "none";
      });

    if (allHidden) {
      const scrollContainer = document.querySelector(SELECTORS.SCROLL_CONTAINER);
      if (!scrollContainer) return;

      function updateScrollClass() {
        if (scrollContainer.scrollTop > 0) {
          scrollContainer.classList.add("feedlyFrame--scrolled");
        } else {
          scrollContainer.classList.remove("feedlyFrame--scrolled");
        }
      }

      updateScrollClass();
      scrollContainer.removeEventListener("scroll", updateScrollClass);
      scrollContainer.addEventListener("scroll", updateScrollClass);
    }
  }

  // ==================== 侧边栏刷新 ====================

  function setupSidebarItemRefresh(item) {
    if (item.hasAttribute("data-refresh-handler")) return;
    item.setAttribute("data-refresh-handler", "true");

    item.addEventListener(
      "click",
      function (e) {
        if (!this.classList.contains("LeftnavItem--selected")) return;
        if (!e.target.closest(".LeftnavItem__label")) return;

        e.preventDefault();
        e.stopPropagation();

        const refreshBtn = findRefreshButton();
        if (refreshBtn) {
          refreshBtn.click();
        }
      },
      true,
    );
  }

  function handleSidebarRefresh() {
    const items = document.querySelectorAll(SELECTORS.LEFTMENU_ITEM);
    const unboundItems = Array.from(items).filter((item) => !item.hasAttribute("data-refresh-handler"));
    if (unboundItems.length > 0) {
      unboundItems.forEach(setupSidebarItemRefresh);
    }
  }

  // ==================== 主函数 ====================

  function hideElements() {
    hideSimpleElements();

    const articleToolbars = document.querySelectorAll(SELECTORS.ARTICLE_TOOLBAR);
    articleToolbars.forEach(setupArticleToolbar);

    hideRecommendations();
    optimizeTopHeaderBar();
  }

  // ==================== 初始化 ====================

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", hideElements);
  } else {
    hideElements();
  }

  const observer = new MutationObserver(hideElements);

  if (document.body) {
    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });
  } else {
    document.addEventListener("DOMContentLoaded", () => {
      observer.observe(document.body, {
        childList: true,
        subtree: true,
      });
    });
  }

  const sidebarObserver = new MutationObserver(handleSidebarRefresh);
  if (document.body) {
    sidebarObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });
  } else {
    document.addEventListener("DOMContentLoaded", () => {
      sidebarObserver.observe(document.body, {
        childList: true,
        subtree: true,
      });
    });
  }
})();
