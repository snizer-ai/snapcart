(function () {
  "use strict";

  const { DEFAULT_CATEGORIES, createSampleItems, svgCardDataUrl } = window.SnapCartDefaults;
  const { loadState, saveState, estimateStateBytes } = window.SnapCartStorage;
  const { processImageFile, LiveCameraController } = window.SnapCartCamera;

  const state = {
    view: "catalog", // "catalog" | "shopping"
    selectedCategoryId: "all",
    searchQuery: "",
    groupByCategory: true,
    shoppingLayout: "cards", // "cards" | "compact"
    categories: [],
    items: [],
    cart: [] // [{ itemId, qty, checked }]
  };

  // Transient modal state
  let modalPhotoDataUrl = null;
  let modalSelectedCategoryId = null;
  let cameraController = null;
  let deferredInstallPrompt = null;
  let swRegistered = false;

  // DOM helpers
  const $ = (id) => document.getElementById(id);

  function uid(prefix) {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showToast(message) {
    const container = $("toastContainer");
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 2800);
  }

  function getCategory(categoryId) {
    return (
      state.categories.find((c) => c.id === categoryId) ||
      state.categories[0] || { id: "uncategorized", name: "Other", emoji: "📦", color: "#64748B" }
    );
  }

  function getCartEntry(itemId) {
    return state.cart.find((c) => c.itemId === itemId) || null;
  }

  async function persist() {
    try {
      await saveState({
        categories: state.categories,
        items: state.items,
        cart: state.cart,
        groupByCategory: state.groupByCategory,
        shoppingLayout: state.shoppingLayout
      });
    } catch (err) {
      showToast(err.message || "Could not save changes.");
    }
  }

  // ---------------- CART ACTIONS ----------------
  function addToCart(itemId, customQty) {
    const item = state.items.find((i) => i.id === itemId);
    if (!item) return;

    const existing = getCartEntry(itemId);
    if (existing) {
      existing.qty = Math.min(99, existing.qty + (customQty || 1));
      existing.checked = false;
    } else {
      state.cart.push({
        itemId,
        qty: Math.max(1, customQty || item.defaultQty || 1),
        checked: false
      });
    }
    persist();
    renderAll();
    showToast(`Added "${item.name}" to shopping list`);
  }

  function updateCartQty(itemId, delta) {
    const idx = state.cart.findIndex((c) => c.itemId === itemId);
    if (idx === -1) return;
    const nextQty = state.cart[idx].qty + delta;
    if (nextQty <= 0) {
      const item = state.items.find((i) => i.id === itemId);
      state.cart.splice(idx, 1);
      if (item) showToast(`Removed "${item.name}" from cart`);
    } else {
      state.cart[idx].qty = Math.min(99, nextQty);
    }
    persist();
    renderAll();
  }

  function removeFromCart(itemId) {
    state.cart = state.cart.filter((c) => c.itemId !== itemId);
    persist();
    renderAll();
  }

  function toggleCartChecked(itemId) {
    const entry = getCartEntry(itemId);
    if (!entry) return;
    entry.checked = !entry.checked;
    persist();
    renderAll();
  }

  function clearCheckedItems() {
    const checkedCount = state.cart.filter((c) => c.checked).length;
    if (!checkedCount) {
      showToast("No checked items to clear.");
      return;
    }
    state.cart = state.cart.filter((c) => !c.checked);
    persist();
    renderAll();
    showToast(`Cleared ${checkedCount} picked-up item${checkedCount > 1 ? "s" : ""}`);
  }

  function finishShoppingTrip() {
    if (!state.cart.length) return;
    const remaining = state.cart.filter((c) => !c.checked).length;
    if (remaining > 0) {
      const ok = window.confirm(
        `You still have ${remaining} unchecked item${remaining > 1 ? "s" : ""} on your list. Clear the entire shopping cart and finish this trip? (Your household photos stay saved in My Items.)`
      );
      if (!ok) return;
    }
    state.cart = [];
    persist();
    renderAll();
    showToast("Shopping trip finished! Your photo catalog is ready for next time.");
  }

  // ---------------- VIEW & RENDERING ----------------
  function switchView(viewName) {
    state.view = viewName;
    $("tabCatalog").classList.toggle("active", viewName === "catalog");
    $("tabCatalog").setAttribute("aria-selected", String(viewName === "catalog"));
    $("tabShopping").classList.toggle("active", viewName === "shopping");
    $("tabShopping").setAttribute("aria-selected", String(viewName === "shopping"));

    $("viewCatalog").classList.toggle("active", viewName === "catalog");
    $("viewShopping").classList.toggle("active", viewName === "shopping");

    renderFloatingCartBar();
  }

  function renderHeaderBadges() {
    $("catalogCountBadge").textContent = String(state.items.length);

    // Prune any orphaned cart entries
    const validIds = new Set(state.items.map((i) => i.id));
    state.cart = state.cart.filter((c) => validIds.has(c.itemId));

    const totalCartItems = state.cart.length;
    const cartBadge = $("cartCountBadge");
    cartBadge.textContent = String(totalCartItems);
    cartBadge.classList.toggle("empty", totalCartItems === 0);
  }

  function renderFloatingCartBar() {
    const bar = $("floatingCartBar");
    if (state.view !== "catalog" || state.cart.length === 0) {
      bar.classList.add("hidden");
      return;
    }

    bar.classList.remove("hidden");
    const thumbsEl = $("floatingCartThumbs");
    thumbsEl.innerHTML = "";
    const previewEntries = state.cart.slice(0, 4);
    previewEntries.forEach((entry) => {
      const item = state.items.find((i) => i.id === entry.itemId);
      if (!item) return;
      const img = document.createElement("img");
      img.src = item.photoDataUrl;
      img.alt = item.name;
      thumbsEl.appendChild(img);
    });

    const totalUnits = state.cart.reduce((sum, c) => sum + c.qty, 0);
    $("floatingCartTitle").textContent = `${state.cart.length} item${state.cart.length === 1 ? "" : "s"} in cart (${totalUnits} total)`;
    const names = state.cart
      .slice(0, 3)
      .map((c) => {
        const it = state.items.find((i) => i.id === c.itemId);
        return it ? it.name : "";
      })
      .filter(Boolean)
      .join(", ");
    $("floatingCartSub").textContent =
      state.cart.length > 3 ? `${names} + ${state.cart.length - 3} more` : names;
  }

  function renderCategoryFilterStrip() {
    const strip = $("categoryFilterStrip");
    strip.innerHTML = "";

    const allChip = document.createElement("button");
    allChip.className = `cat-chip ${state.selectedCategoryId === "all" ? "active" : ""}`;
    allChip.innerHTML = `<span>🏠 All Items</span><span class="chip-count">${state.items.length}</span>`;
    allChip.addEventListener("click", () => {
      state.selectedCategoryId = "all";
      renderCatalog();
      renderCategoryFilterStrip();
    });
    strip.appendChild(allChip);

    state.categories.forEach((cat) => {
      const count = state.items.filter((i) => i.categoryId === cat.id).length;
      const chip = document.createElement("button");
      chip.className = `cat-chip ${state.selectedCategoryId === cat.id ? "active" : ""}`;
      chip.innerHTML = `<span>${escapeHtml(cat.emoji)} ${escapeHtml(cat.name)}</span><span class="chip-count">${count}</span>`;
      chip.addEventListener("click", () => {
        state.selectedCategoryId = cat.id;
        renderCatalog();
        renderCategoryFilterStrip();
      });
      strip.appendChild(chip);
    });
  }

  function createCatalogCard(item) {
    const cat = getCategory(item.categoryId);
    const cartEntry = getCartEntry(item.id);
    const card = document.createElement("article");
    card.className = `item-card ${cartEntry ? "in-cart" : ""}`;

    const unitText = item.unit ? ` • ${item.defaultQty || 1} ${item.unit}` : "";
    const metaText = [item.notes, item.unit ? `Default: ${item.defaultQty || 1} ${item.unit}` : ""]
      .filter(Boolean)
      .join(" · ");

    card.innerHTML = `
      <div class="item-photo-wrap" data-action="zoom">
        <img src="${item.photoDataUrl}" alt="${escapeHtml(item.name)}" loading="lazy" />
        <span class="card-cat-badge">
          <span>${escapeHtml(cat.emoji)}</span>
          <span>${escapeHtml(cat.name)}</span>
        </span>
        <button type="button" class="card-edit-btn" data-action="edit" title="Edit item &amp; photo" aria-label="Edit ${escapeHtml(item.name)}">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
          </svg>
        </button>
        ${cartEntry ? `<span class="card-cart-ribbon">In Cart • ${cartEntry.qty}</span>` : ""}
      </div>
      <div class="item-body">
        <h4 class="item-title">${escapeHtml(item.name)}</h4>
        <div class="item-meta">${escapeHtml(metaText || `Category: ${cat.name}`)}</div>
        <div class="item-card-footer">
          ${
            cartEntry
              ? `
            <div class="qty-stepper" aria-label="Cart quantity">
              <button type="button" class="qty-btn" data-action="dec" aria-label="Decrease quantity">&minus;</button>
              <span class="qty-label">${cartEntry.qty} in cart</span>
              <button type="button" class="qty-btn" data-action="inc" aria-label="Increase quantity">+</button>
            </div>
          `
              : `
            <button type="button" class="btn-add-cart" data-action="add">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <line x1="12" y1="5" x2="12" y2="19"></line>
                <line x1="5" y1="12" x2="19" y2="12"></line>
              </svg>
              <span>Add to Cart${unitText ? "" : ""}</span>
            </button>
          `
          }
        </div>
      </div>
    `;

    card.querySelector('[data-action="zoom"]').addEventListener("click", (e) => {
      if (e.target.closest('[data-action="edit"]')) return;
      openLightbox(item);
    });
    card.querySelector('[data-action="edit"]').addEventListener("click", (e) => {
      e.stopPropagation();
      openItemModal(item.id);
    });

    const addBtn = card.querySelector('[data-action="add"]');
    if (addBtn) {
      addBtn.addEventListener("click", () => addToCart(item.id));
    }
    const incBtn = card.querySelector('[data-action="inc"]');
    if (incBtn) {
      incBtn.addEventListener("click", () => updateCartQty(item.id, 1));
    }
    const decBtn = card.querySelector('[data-action="dec"]');
    if (decBtn) {
      decBtn.addEventListener("click", () => updateCartQty(item.id, -1));
    }

    return card;
  }

  function renderCatalog() {
    const hasSamples = state.items.some((i) => i.isSample);
    $("sampleBanner").classList.toggle("hidden", !hasSamples);

    const container = $("catalogContainer");
    container.innerHTML = "";

    const query = state.searchQuery.trim().toLowerCase();
    const filtered = state.items.filter((item) => {
      const matchesCat = state.selectedCategoryId === "all" || item.categoryId === state.selectedCategoryId;
      if (!matchesCat) return false;
      if (!query) return true;
      const cat = getCategory(item.categoryId);
      return (
        item.name.toLowerCase().includes(query) ||
        (item.notes && item.notes.toLowerCase().includes(query)) ||
        cat.name.toLowerCase().includes(query)
      );
    });

    if (state.items.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path>
              <circle cx="12" cy="13" r="4"></circle>
            </svg>
          </div>
          <h3>Your Household Photo Catalog is Empty</h3>
          <p>Walk around your kitchen, pantry, or bathroom and snap pictures of items you buy regularly. Organize them by category, then tap to build your visual shopping list.</p>
          <div class="empty-state-actions">
            <button type="button" class="btn btn-primary" id="emptySnapBtn">Snap Your First Item</button>
            <button type="button" class="btn btn-outline" id="emptyLoadSamplesBtn">Load Sample Photos</button>
          </div>
        </div>
      `;
      container.querySelector("#emptySnapBtn").addEventListener("click", () => openItemModal(null));
      container.querySelector("#emptyLoadSamplesBtn").addEventListener("click", loadSampleItems);
      return;
    }

    if (filtered.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <h3>No matching household items</h3>
          <p>No photos matched your current filter or search.</p>
          <div class="empty-state-actions">
            <button type="button" class="btn btn-outline" id="emptyResetFilters">Show All Items</button>
            <button type="button" class="btn btn-primary" id="emptySnapNew">+ Snap "${escapeHtml(state.searchQuery || "New Item")}"</button>
          </div>
        </div>
      `;
      container.querySelector("#emptyResetFilters").addEventListener("click", () => {
        state.selectedCategoryId = "all";
        state.searchQuery = "";
        $("searchInput").value = "";
        $("btnClearSearch").classList.add("hidden");
        renderCategoryFilterStrip();
        renderCatalog();
      });
      container.querySelector("#emptySnapNew").addEventListener("click", () => {
        openItemModal(null, state.searchQuery.trim());
      });
      return;
    }

    const shouldGroup = state.groupByCategory && state.selectedCategoryId === "all";
    if (shouldGroup) {
      const grouped = new Map();
      state.categories.forEach((cat) => grouped.set(cat.id, []));
      filtered.forEach((item) => {
        const key = grouped.has(item.categoryId) ? item.categoryId : state.categories[0]?.id;
        if (!grouped.has(key)) grouped.set(key, []);
        grouped.get(key).push(item);
      });

      state.categories.forEach((cat) => {
        const list = grouped.get(cat.id) || [];
        if (list.length === 0) return;

        const section = document.createElement("section");
        section.className = "category-section";
        section.innerHTML = `
          <div class="category-section-header">
            <div class="category-section-title">
              <span class="cat-dot" style="background:${escapeHtml(cat.color)}"></span>
              <h3>${escapeHtml(cat.emoji)} ${escapeHtml(cat.name)}</h3>
              <span class="category-section-count">${list.length}</span>
            </div>
          </div>
        `;
        const grid = document.createElement("div");
        grid.className = "items-grid";
        list.forEach((item) => grid.appendChild(createCatalogCard(item)));
        section.appendChild(grid);
        container.appendChild(section);
      });
    } else {
      const grid = document.createElement("div");
      grid.className = "items-grid";
      filtered.forEach((item) => grid.appendChild(createCatalogCard(item)));
      container.appendChild(grid);
    }
  }

  function createShoppingCard(entry, item, cat) {
    const card = document.createElement("article");
    card.className = `shop-card ${entry.checked ? "checked" : ""}`;
    const qtyLabel = item.unit ? `${entry.qty} ${item.unit}` : `${entry.qty}`;

    card.innerHTML = `
      <div class="item-photo-wrap" data-action="zoom">
        <img src="${item.photoDataUrl}" alt="${escapeHtml(item.name)}" />
        <span class="card-cat-badge">
          <span>${escapeHtml(cat.emoji)}</span>
          <span>${escapeHtml(cat.name)}</span>
        </span>
        <button type="button" class="card-edit-btn" data-action="remove" title="Remove from shopping list" aria-label="Remove ${escapeHtml(item.name)}">&times;</button>
      </div>
      <div class="item-body">
        <h4 class="item-title">${escapeHtml(item.name)}</h4>
        <div class="item-meta">
          <strong>Need: ${escapeHtml(qtyLabel)}</strong>${item.notes ? ` · ${escapeHtml(item.notes)}` : ""}
        </div>
        <div class="shop-card-footer">
          <div class="shop-qty-mini">
            <button type="button" data-action="dec" aria-label="Decrease quantity">&minus;</button>
            <span>${entry.qty}</span>
            <button type="button" data-action="inc" aria-label="Increase quantity">+</button>
          </div>
          <button type="button" class="btn-check-item" data-action="toggle">
            ${entry.checked ? "✓ Picked Up" : "Got It"}
          </button>
        </div>
      </div>
    `;

    card.querySelector('[data-action="zoom"]').addEventListener("click", (e) => {
      if (e.target.closest('[data-action="remove"]')) return;
      openLightbox(item);
    });
    card.querySelector('[data-action="remove"]').addEventListener("click", (e) => {
      e.stopPropagation();
      removeFromCart(item.id);
    });
    card.querySelector('[data-action="dec"]').addEventListener("click", () => updateCartQty(item.id, -1));
    card.querySelector('[data-action="inc"]').addEventListener("click", () => updateCartQty(item.id, 1));
    card.querySelector('[data-action="toggle"]').addEventListener("click", () => toggleCartChecked(item.id));
    return card;
  }

  function createShoppingCompactRow(entry, item, cat) {
    const row = document.createElement("div");
    row.className = `shop-row ${entry.checked ? "checked" : ""}`;
    const qtyLabel = item.unit ? `${entry.qty} ${item.unit}` : `Qty ${entry.qty}`;

    row.innerHTML = `
      <button type="button" class="shop-row-check" data-action="toggle" aria-label="Mark ${escapeHtml(item.name)} as picked up">
        ${entry.checked ? "✓" : ""}
      </button>
      <img class="shop-row-thumb" src="${item.photoDataUrl}" alt="${escapeHtml(item.name)}" data-action="zoom" />
      <div class="shop-row-info">
        <div class="shop-row-title">${escapeHtml(item.name)}</div>
        <div class="shop-row-meta">
          <strong>${escapeHtml(qtyLabel)}</strong> · ${escapeHtml(cat.emoji)} ${escapeHtml(cat.name)}${item.notes ? ` · ${escapeHtml(item.notes)}` : ""}
        </div>
      </div>
      <div class="shop-row-actions">
        <div class="shop-qty-mini">
          <button type="button" data-action="dec" aria-label="Decrease quantity">&minus;</button>
          <span>${entry.qty}</span>
          <button type="button" data-action="inc" aria-label="Increase quantity">+</button>
        </div>
        <button type="button" class="btn-remove-cart" data-action="remove" title="Remove from list" aria-label="Remove">&times;</button>
      </div>
    `;

    row.querySelector('[data-action="toggle"]').addEventListener("click", () => toggleCartChecked(item.id));
    row.querySelector('[data-action="zoom"]').addEventListener("click", () => openLightbox(item));
    row.querySelector('[data-action="dec"]').addEventListener("click", () => updateCartQty(item.id, -1));
    row.querySelector('[data-action="inc"]').addEventListener("click", () => updateCartQty(item.id, 1));
    row.querySelector('[data-action="remove"]').addEventListener("click", () => removeFromCart(item.id));
    return row;
  }

  function renderShoppingList() {
    const total = state.cart.length;
    const checkedEntries = state.cart.filter((c) => c.checked);
    const pendingEntries = state.cart.filter((c) => !c.checked);
    const pct = total === 0 ? 0 : Math.round((checkedEntries.length / total) * 100);

    $("shoppingProgressText").textContent = `${checkedEntries.length} of ${total} picked up`;
    $("shoppingProgressFill").style.width = `${pct}%`;

    $("btnLayoutCards").classList.toggle("active", state.shoppingLayout === "cards");
    $("btnLayoutCompact").classList.toggle("active", state.shoppingLayout === "compact");

    const container = $("shoppingContainer");
    container.innerHTML = "";

    if (total === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <circle cx="9" cy="21" r="1"></circle>
              <circle cx="20" cy="21" r="1"></circle>
              <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path>
            </svg>
          </div>
          <h3>Your Shopping Cart is Empty</h3>
          <p>Add household items you need to buy from your photo catalog, or snap a brand-new item directly into your shopping list.</p>
          <div class="empty-state-actions">
            <button type="button" class="btn btn-primary" id="shopEmptyBrowse">Browse My Items</button>
            <button type="button" class="btn btn-outline" id="shopEmptySnap">+ Snap New Item to Cart</button>
          </div>
        </div>
      `;
      container.querySelector("#shopEmptyBrowse").addEventListener("click", () => switchView("catalog"));
      container.querySelector("#shopEmptySnap").addEventListener("click", () => openItemModal(null));
      return;
    }

    // Group pending items by category order
    if (pendingEntries.length > 0) {
      state.categories.forEach((cat) => {
        const catEntries = pendingEntries.filter((entry) => {
          const item = state.items.find((i) => i.id === entry.itemId);
          return item && item.categoryId === cat.id;
        });
        if (catEntries.length === 0) return;

        const section = document.createElement("section");
        section.className = "category-section";
        section.innerHTML = `
          <div class="category-section-header">
            <div class="category-section-title">
              <span class="cat-dot" style="background:${escapeHtml(cat.color)}"></span>
              <h3>${escapeHtml(cat.emoji)} ${escapeHtml(cat.name)}</h3>
              <span class="category-section-count">${catEntries.length}</span>
            </div>
          </div>
        `;

        const listWrap = document.createElement("div");
        listWrap.className =
          state.shoppingLayout === "cards" ? "shopping-cards-grid" : "shopping-compact-list";

        catEntries.forEach((entry) => {
          const item = state.items.find((i) => i.id === entry.itemId);
          if (!item) return;
          listWrap.appendChild(
            state.shoppingLayout === "cards"
              ? createShoppingCard(entry, item, cat)
              : createShoppingCompactRow(entry, item, cat)
          );
        });
        section.appendChild(listWrap);
        container.appendChild(section);
      });
    } else {
      const doneBanner = document.createElement("div");
      doneBanner.className = "sample-banner";
      doneBanner.innerHTML = `
        <div class="sample-banner-text">
          <strong>All ${total} items picked up!</strong> Tap <em>Finish Trip</em> when you're ready to clear your cart.
        </div>
        <button type="button" class="btn btn-sm btn-primary" id="btnAllDoneFinish">Finish Trip</button>
      `;
      doneBanner.querySelector("#btnAllDoneFinish").addEventListener("click", finishShoppingTrip);
      container.appendChild(doneBanner);
    }

    // Picked-up section
    if (checkedEntries.length > 0) {
      const pickedSection = document.createElement("section");
      pickedSection.className = "picked-up-section";
      pickedSection.innerHTML = `
        <div class="picked-up-header">
          <h3>In Basket (${checkedEntries.length})</h3>
        </div>
      `;
      const pickedWrap = document.createElement("div");
      pickedWrap.className =
        state.shoppingLayout === "cards" ? "shopping-cards-grid" : "shopping-compact-list";

      checkedEntries.forEach((entry) => {
        const item = state.items.find((i) => i.id === entry.itemId);
        if (!item) return;
        const cat = getCategory(item.categoryId);
        pickedWrap.appendChild(
          state.shoppingLayout === "cards"
            ? createShoppingCard(entry, item, cat)
            : createShoppingCompactRow(entry, item, cat)
        );
      });
      pickedSection.appendChild(pickedWrap);
      container.appendChild(pickedSection);
    }
  }

  function renderAll() {
    renderHeaderBadges();
    renderCategoryFilterStrip();
    renderCatalog();
    renderShoppingList();
    renderFloatingCartBar();
  }

  // ---------------- ITEM MODAL & CAMERA ----------------
  function stopLiveCamera() {
    if (cameraController) {
      cameraController.stop();
    }
    $("cameraLiveWrap").classList.add("hidden");
  }

  function updatePhotoStageUI() {
    const hasPhoto = Boolean(modalPhotoDataUrl);
    $("photoPreviewWrap").classList.toggle("hidden", !hasPhoto);
    $("photoEmptyWrap").classList.toggle("hidden", hasPhoto);
    if (hasPhoto) {
      $("photoPreviewImg").src = modalPhotoDataUrl;
    } else {
      $("photoPreviewImg").removeAttribute("src");
    }
  }

  function renderModalCategoryPills() {
    const grid = $("itemCategoryGrid");
    grid.innerHTML = "";
    state.categories.forEach((cat) => {
      const pill = document.createElement("button");
      pill.type = "button";
      pill.className = `cat-select-pill ${modalSelectedCategoryId === cat.id ? "selected" : ""}`;
      pill.innerHTML = `<span>${escapeHtml(cat.emoji)}</span><span>${escapeHtml(cat.name)}</span>`;
      pill.addEventListener("click", () => {
        modalSelectedCategoryId = cat.id;
        renderModalCategoryPills();
      });
      grid.appendChild(pill);
    });
  }

  function openItemModal(itemId, prefillName) {
    stopLiveCamera();
    $("cameraErrorMsg").classList.add("hidden");
    $("inlineCategoryForm").classList.add("hidden");

    const editingItem = itemId ? state.items.find((i) => i.id === itemId) : null;
    $("editItemId").value = editingItem ? editingItem.id : "";
    $("itemModalTitle").textContent = editingItem ? "Edit Household Item" : "Snap Household Item";
    $("btnSaveItem").textContent = editingItem ? "Save Changes" : "Save Household Item";
    $("btnDeleteItem").classList.toggle("hidden", !editingItem);

    if (editingItem) {
      modalPhotoDataUrl = editingItem.photoDataUrl;
      modalSelectedCategoryId = editingItem.categoryId;
      $("itemNameInput").value = editingItem.name;
      $("itemQtyInput").value = editingItem.defaultQty || 1;
      $("itemUnitInput").value = editingItem.unit || "";
      $("itemNotesInput").value = editingItem.notes || "";
      $("addToCartOnSaveRow").classList.add("hidden");
      $("itemAddToCartCheck").checked = false;
    } else {
      modalPhotoDataUrl = null;
      modalSelectedCategoryId =
        state.selectedCategoryId !== "all"
          ? state.selectedCategoryId
          : state.categories[0]?.id || "produce";
      $("itemNameInput").value = prefillName || "";
      $("itemQtyInput").value = 1;
      $("itemUnitInput").value = "";
      $("itemNotesInput").value = "";
      $("addToCartOnSaveRow").classList.remove("hidden");
      $("itemAddToCartCheck").checked = state.view === "shopping";
    }

    updatePhotoStageUI();
    renderModalCategoryPills();
    $("itemModal").classList.remove("hidden");
    setTimeout(() => $("itemNameInput").focus(), 50);
  }

  function closeModal(modalId) {
    if (modalId === "itemModal") {
      stopLiveCamera();
    }
    $(modalId).classList.add("hidden");
  }

  async function startLiveCamera() {
    $("cameraErrorMsg").classList.add("hidden");
    if (!cameraController) {
      cameraController = new LiveCameraController($("cameraVideo"));
    }
    $("photoEmptyWrap").classList.add("hidden");
    $("photoPreviewWrap").classList.add("hidden");
    $("cameraLiveWrap").classList.remove("hidden");
    try {
      await cameraController.start();
    } catch (err) {
      stopLiveCamera();
      updatePhotoStageUI();
      $("cameraErrorMsg").textContent = err.message;
      $("cameraErrorMsg").classList.remove("hidden");
    }
  }

  async function handleFileSelection(file) {
    if (!file) return;
    try {
      const compressed = await processImageFile(file);
      stopLiveCamera();
      modalPhotoDataUrl = compressed;
      updatePhotoStageUI();
      $("cameraErrorMsg").classList.add("hidden");
    } catch (err) {
      showToast(err.message || "Could not process image.");
    }
  }

  function handleSaveItemForm(e) {
    e.preventDefault();
    const name = $("itemNameInput").value.trim();
    if (!name) {
      showToast("Please enter an item name.");
      $("itemNameInput").focus();
      return;
    }

    const cat = getCategory(modalSelectedCategoryId);
    if (!modalPhotoDataUrl) {
      // Fall back to a clean visual card with category emoji if user skipped camera
      modalPhotoDataUrl = svgCardDataUrl("#F3EFE7", "#E6DFD1", cat.color, cat.emoji, name.slice(0, 22));
    }

    const editId = $("editItemId").value;
    const defaultQty = Math.max(1, parseInt($("itemQtyInput").value, 10) || 1);
    const unit = $("itemUnitInput").value.trim();
    const notes = $("itemNotesInput").value.trim();

    if (editId) {
      const target = state.items.find((i) => i.id === editId);
      if (target) {
        target.name = name;
        target.categoryId = cat.id;
        target.defaultQty = defaultQty;
        target.unit = unit;
        target.notes = notes;
        target.photoDataUrl = modalPhotoDataUrl;
        target.isSample = false;
      }
      showToast(`Updated "${name}"`);
    } else {
      const newItem = {
        id: uid("item"),
        name,
        categoryId: cat.id,
        defaultQty,
        unit,
        notes,
        photoDataUrl: modalPhotoDataUrl,
        isSample: false,
        createdAt: Date.now()
      };
      state.items.unshift(newItem);

      if ($("itemAddToCartCheck").checked) {
        state.cart.push({
          itemId: newItem.id,
          qty: defaultQty,
          checked: false
        });
        showToast(`Saved "${name}" & added to shopping list`);
      } else {
        showToast(`Saved "${name}" to ${cat.name}`);
      }
    }

    persist();
    closeModal("itemModal");
    renderAll();
  }

  function handleDeleteCurrentItem() {
    const editId = $("editItemId").value;
    if (!editId) return;
    const target = state.items.find((i) => i.id === editId);
    if (!target) return;
    if (!window.confirm(`Delete "${target.name}" from your household catalog?`)) return;

    state.items = state.items.filter((i) => i.id !== editId);
    state.cart = state.cart.filter((c) => c.itemId !== editId);
    persist();
    closeModal("itemModal");
    renderAll();
    showToast(`Deleted "${target.name}"`);
  }

  // ---------------- LIGHTBOX ----------------
  function openLightbox(item) {
    const cat = getCategory(item.categoryId);
    $("lightboxImg").src = item.photoDataUrl;
    $("lightboxImg").alt = item.name;
    $("lightboxCat").textContent = `${cat.emoji} ${cat.name}`;
    $("lightboxTitle").textContent = item.name;
    const detail = [item.unit ? `Default: ${item.defaultQty || 1} ${item.unit}` : "", item.notes]
      .filter(Boolean)
      .join(" · ");
    $("lightboxNotes").textContent = detail;
    $("lightboxModal").classList.remove("hidden");
  }

  // ---------------- CATEGORIES MANAGEMENT ----------------
  function renderCategoriesManageList() {
    const list = $("categoriesList");
    list.innerHTML = "";
    state.categories.forEach((cat, idx) => {
      const itemCount = state.items.filter((i) => i.categoryId === cat.id).length;
      const li = document.createElement("li");
      li.className = "cat-manage-item";
      li.innerHTML = `
        <span class="cat-dot" style="background:${escapeHtml(cat.color)}"></span>
        <span>${escapeHtml(cat.emoji)}</span>
        <span class="cat-manage-name">${escapeHtml(cat.name)}</span>
        <span class="cat-manage-count">${itemCount} item${itemCount === 1 ? "" : "s"}</span>
        <div class="cat-order-btns">
          <button type="button" class="mini-icon-btn" data-action="up" ${idx === 0 ? "disabled" : ""} title="Move up">&uarr;</button>
          <button type="button" class="mini-icon-btn" data-action="down" ${idx === state.categories.length - 1 ? "disabled" : ""} title="Move down">&darr;</button>
          <button type="button" class="mini-icon-btn" data-action="delete" ${state.categories.length <= 1 ? "disabled" : ""} title="Delete category">&times;</button>
        </div>
      `;

      li.querySelector('[data-action="up"]').addEventListener("click", () => {
        if (idx === 0) return;
        const [moved] = state.categories.splice(idx, 1);
        state.categories.splice(idx - 1, 0, moved);
        persist();
        renderCategoriesManageList();
        renderAll();
      });

      li.querySelector('[data-action="down"]').addEventListener("click", () => {
        if (idx >= state.categories.length - 1) return;
        const [moved] = state.categories.splice(idx, 1);
        state.categories.splice(idx + 1, 0, moved);
        persist();
        renderCategoriesManageList();
        renderAll();
      });

      li.querySelector('[data-action="delete"]').addEventListener("click", () => {
        if (state.categories.length <= 1) return;
        const fallback = state.categories.find((c) => c.id !== cat.id);
        if (itemCount > 0) {
          const ok = window.confirm(
            `Delete "${cat.name}"? Its ${itemCount} item(s) will move to "${fallback.name}".`
          );
          if (!ok) return;
          state.items.forEach((it) => {
            if (it.categoryId === cat.id) it.categoryId = fallback.id;
          });
        }
        state.categories = state.categories.filter((c) => c.id !== cat.id);
        if (state.selectedCategoryId === cat.id) state.selectedCategoryId = "all";
        persist();
        renderCategoriesManageList();
        renderAll();
      });

      list.appendChild(li);
    });
  }

  function createCategory(name, emoji, color) {
    const cleanName = name.trim();
    if (!cleanName) return null;
    const cat = {
      id: uid("cat"),
      name: cleanName,
      emoji: (emoji || "📦").trim() || "📦",
      color: color || "#1F6F50"
    };
    state.categories.push(cat);
    persist();
    renderAll();
    return cat;
  }

  function updatePwaStatusUI() {
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    const statusEl = $("pwaStatusText");
    const modalBtn = $("btnInstallFromModal");
    const headerBtn = $("btnInstallApp");

    if (headerBtn) {
      headerBtn.classList.toggle("hidden", !deferredInstallPrompt || isStandalone);
    }
    if (modalBtn) {
      modalBtn.classList.toggle("hidden", !deferredInstallPrompt || isStandalone);
    }
    if (statusEl) {
      if (isStandalone) {
        statusEl.textContent = "Installed as a standalone web app. Offline caching is active.";
      } else if (swRegistered) {
        statusEl.textContent =
          "Offline mode is ready (service worker active). You can install SnapCart from your browser menu or the Install button when served over HTTPS or localhost.";
      } else if (window.location.protocol === "file:") {
        statusEl.textContent =
          "Opened directly from disk. Serve over HTTP/HTTPS (e.g., serve.ps1 or static hosting) to enable offline service worker caching and home-screen install.";
      } else {
        statusEl.textContent =
          "Offline service worker requires HTTPS (or localhost). Local photo storage in IndexedDB is active.";
      }
    }
  }

  async function promptInstallApp() {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    try {
      const choice = await deferredInstallPrompt.userChoice;
      if (choice && choice.outcome === "accepted") {
        showToast("Installing SnapCart...");
      }
    } finally {
      deferredInstallPrompt = null;
      updatePwaStatusUI();
    }
  }

  function initPwaSupport() {
    const syncOnlineBadge = () => {
      const badge = $("offlineBadge");
      if (badge) badge.classList.toggle("hidden", navigator.onLine !== false);
    };
    window.addEventListener("online", syncOnlineBadge);
    window.addEventListener("offline", syncOnlineBadge);
    syncOnlineBadge();

    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      updatePwaStatusUI();
    });

    window.addEventListener("appinstalled", () => {
      deferredInstallPrompt = null;
      updatePwaStatusUI();
      showToast("SnapCart installed!");
    });

    if (
      "serviceWorker" in navigator &&
      (window.location.protocol === "https:" ||
        window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1")
    ) {
      navigator.serviceWorker
        .register("./sw.js")
        .then(() => {
          swRegistered = true;
          updatePwaStatusUI();
        })
        .catch((err) => {
          console.warn("Service worker registration skipped:", err);
          updatePwaStatusUI();
        });
    } else {
      updatePwaStatusUI();
    }
  }

  // ---------------- BACKUP & SAMPLES ----------------
  function openBackupModal() {
    updatePwaStatusUI();
    const bytes = estimateStateBytes({
      categories: state.categories,
      items: state.items,
      cart: state.cart
    });
    const kb = Math.max(1, Math.round(bytes / 1024));
    $("storageStats").innerHTML = `
      <div class="stat-box"><strong>${state.items.length}</strong><span>Item Photos</span></div>
      <div class="stat-box"><strong>${state.categories.length}</strong><span>Categories</span></div>
      <div class="stat-box"><strong>${kb} KB</strong><span>Storage Used</span></div>
    `;
    $("backupModal").classList.remove("hidden");
  }

  function exportBackup() {
    const payload = {
      app: "SnapCart",
      version: 1,
      exportedAt: new Date().toISOString(),
      categories: state.categories,
      items: state.items,
      cart: state.cart
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `snapcart-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast("Backup exported!");
  }

  function importBackupFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!Array.isArray(parsed.categories) || !Array.isArray(parsed.items)) {
          throw new Error("Invalid SnapCart backup format.");
        }
        state.categories = parsed.categories;
        state.items = parsed.items;
        state.cart = Array.isArray(parsed.cart) ? parsed.cart : [];
        state.selectedCategoryId = "all";
        persist();
        closeModal("backupModal");
        renderAll();
        showToast(`Imported ${state.items.length} household items!`);
      } catch (err) {
        showToast(err.message || "Could not import backup file.");
      }
    };
    reader.readAsText(file);
  }

  function loadSampleItems() {
    const existingIds = new Set(state.items.map((i) => i.id));
    const samples = createSampleItems().filter((s) => !existingIds.has(s.id));
    if (samples.length === 0) {
      showToast("Sample items are already loaded.");
      return;
    }
    state.items = [...state.items, ...samples];
    persist();
    renderAll();
    showToast(`Loaded ${samples.length} sample household items`);
  }

  function clearSampleItems() {
    state.items = state.items.filter((i) => !i.isSample);
    const validIds = new Set(state.items.map((i) => i.id));
    state.cart = state.cart.filter((c) => validIds.has(c.itemId));
    persist();
    renderAll();
    showToast("Sample items cleared");
  }

  function resetAllData() {
    if (!window.confirm("Clear ALL household item photos, custom categories, and your shopping cart?")) {
      return;
    }
    state.categories = DEFAULT_CATEGORIES.map((c) => ({ ...c }));
    state.items = [];
    state.cart = [];
    state.selectedCategoryId = "all";
    persist();
    closeModal("backupModal");
    renderAll();
    showToast("All data cleared");
  }

  // ---------------- EVENT WIRING & INIT ----------------
  function bindEvents() {
    // View tabs
    $("tabCatalog").addEventListener("click", () => switchView("catalog"));
    $("tabShopping").addEventListener("click", () => switchView("shopping"));
    $("btnGoToShoppingList").addEventListener("click", () => switchView("shopping"));

    // Snap item buttons
    $("btnAddPhotoTop").addEventListener("click", () => openItemModal(null));
    $("fabSnapItem").addEventListener("click", () => openItemModal(null));

    // Search & Group toggle
    $("searchInput").addEventListener("input", (e) => {
      state.searchQuery = e.target.value;
      $("btnClearSearch").classList.toggle("hidden", !state.searchQuery);
      renderCatalog();
    });
    $("btnClearSearch").addEventListener("click", () => {
      state.searchQuery = "";
      $("searchInput").value = "";
      $("btnClearSearch").classList.add("hidden");
      renderCatalog();
    });
    $("toggleGroupByCategory").addEventListener("change", (e) => {
      state.groupByCategory = e.target.checked;
      persist();
      renderCatalog();
    });

    // Sample banner clear
    $("btnClearSamples").addEventListener("click", clearSampleItems);

    // Shopping list controls
    $("btnLayoutCards").addEventListener("click", () => {
      state.shoppingLayout = "cards";
      persist();
      renderShoppingList();
    });
    $("btnLayoutCompact").addEventListener("click", () => {
      state.shoppingLayout = "compact";
      persist();
      renderShoppingList();
    });
    $("btnPrintList").addEventListener("click", () => window.print());
    $("btnClearChecked").addEventListener("click", clearCheckedItems);
    $("btnFinishShopping").addEventListener("click", finishShoppingTrip);

    // Modal close buttons & backdrop click
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => closeModal(btn.getAttribute("data-close-modal")));
    });
    document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) closeModal(backdrop.id);
      });
    });

    // Camera & Photo input inside Item Modal
    $("btnStartCamera").addEventListener("click", startLiveCamera);
    $("btnRetakeLive").addEventListener("click", startLiveCamera);
    $("btnFlipCamera").addEventListener("click", async () => {
      if (!cameraController) return;
      try {
        await cameraController.flip();
      } catch (err) {
        showToast(err.message);
      }
    });
    $("btnShutter").addEventListener("click", () => {
      if (!cameraController) return;
      try {
        modalPhotoDataUrl = cameraController.captureDataUrl();
        stopLiveCamera();
        updatePhotoStageUI();
      } catch (err) {
        showToast(err.message);
      }
    });
    $("btnCancelCamera").addEventListener("click", () => {
      stopLiveCamera();
      updatePhotoStageUI();
    });

    $("photoFileInput").addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      handleFileSelection(file);
      e.target.value = "";
    });
    $("btnReplaceUpload").addEventListener("click", () => $("photoFileInput").click());

    // Drag & drop photo into capture zone
    const dropZone = $("photoDropZone");
    dropZone.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropZone.classList.add("drag-over");
    });
    dropZone.addEventListener("dragleave", () => dropZone.classList.remove("drag-over"));
    dropZone.addEventListener("drop", (e) => {
      e.preventDefault();
      dropZone.classList.remove("drag-over");
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) handleFileSelection(file);
    });

    // Paste image from clipboard while Item Modal is open
    document.addEventListener("paste", (e) => {
      if ($("itemModal").classList.contains("hidden")) return;
      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      for (let i = 0; i < items.length; i += 1) {
        if (items[i].type.startsWith("image/")) {
          const file = items[i].getAsFile();
          if (file) {
            handleFileSelection(file);
            break;
          }
        }
      }
    });

    // Inline category creation inside Item Modal
    $("btnInlineAddCategory").addEventListener("click", () => {
      $("inlineCategoryForm").classList.toggle("hidden");
      if (!$("inlineCategoryForm").classList.contains("hidden")) {
        $("inlineCatName").focus();
      }
    });
    $("btnSaveInlineCat").addEventListener("click", () => {
      const cat = createCategory(
        $("inlineCatName").value,
        $("inlineCatEmoji").value,
        $("inlineCatColor").value
      );
      if (!cat) {
        showToast("Enter a category name.");
        return;
      }
      modalSelectedCategoryId = cat.id;
      $("inlineCatName").value = "";
      $("inlineCategoryForm").classList.add("hidden");
      renderModalCategoryPills();
      showToast(`Created category "${cat.name}"`);
    });

    // Item form submit & delete
    $("itemForm").addEventListener("submit", handleSaveItemForm);
    $("btnDeleteItem").addEventListener("click", handleDeleteCurrentItem);

    // Categories management modal
    const openCatModal = () => {
      renderCategoriesManageList();
      $("categoriesModal").classList.remove("hidden");
    };
    $("btnManageCategories").addEventListener("click", openCatModal);
    $("btnQuickNewCategory").addEventListener("click", openCatModal);
    $("newCategoryForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const cat = createCategory(
        $("newCatName").value,
        $("newCatEmoji").value,
        $("newCatColor").value
      );
      if (!cat) return;
      $("newCatName").value = "";
      renderCategoriesManageList();
      showToast(`Added "${cat.name}"`);
    });

    // Backup & settings modal
    $("btnDataBackup").addEventListener("click", openBackupModal);
    $("btnExportData").addEventListener("click", exportBackup);
    $("importFileInput").addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      importBackupFile(file);
      e.target.value = "";
    });
    $("btnReloadSamples").addEventListener("click", () => {
      loadSampleItems();
      closeModal("backupModal");
    });
    $("btnResetAll").addEventListener("click", resetAllData);
    $("btnInstallApp").addEventListener("click", promptInstallApp);
    $("btnInstallFromModal").addEventListener("click", promptInstallApp);
  }

  async function init() {
    bindEvents();
    initPwaSupport();
    const saved = await loadState();
    if (saved && Array.isArray(saved.categories) && saved.categories.length > 0) {
      state.categories = saved.categories;
      state.items = Array.isArray(saved.items) ? saved.items : [];
      state.cart = Array.isArray(saved.cart) ? saved.cart : [];
      state.groupByCategory = saved.groupByCategory !== undefined ? saved.groupByCategory : true;
      state.shoppingLayout = saved.shoppingLayout || "cards";
    } else {
      state.categories = DEFAULT_CATEGORIES.map((c) => ({ ...c }));
      state.items = createSampleItems();
      state.cart = [];
      await persist();
    }
    $("toggleGroupByCategory").checked = state.groupByCategory;
    renderAll();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
