document.addEventListener("DOMContentLoaded", () => {
  const shop = window.AureaShop;
  const adminLayout = document.getElementById("adminLayout");
  const accessGate = document.getElementById("adminAccessGate");
  const accessMessage = document.getElementById("adminAccessMessage");
  let dashboardInitialized = false;
  let redirecting = false;
  let accessCheckVersion = 0;

  function showAccessGate(message) {
    adminLayout.hidden = true;
    accessGate.hidden = false;
    accessMessage.textContent = message;
  }

  function redirectTo(url) {
    if (redirecting) return;
    redirecting = true;
    window.location.replace(url);
  }

  async function verifyAdminAccess(event, session, version) {
    if (version !== accessCheckVersion || redirecting) return;
    if (!session) {
      if (event === "INITIAL_SESSION" || event === "SIGNED_OUT") {
        redirectTo("index.html?auth=1&return=admin.html");
      }
      return;
    }

    try {
      const user = await shop.getCurrentUser();
      if (version !== accessCheckVersion || redirecting) return;
      if (!user) {
        redirectTo("index.html?auth=1&return=admin.html");
        return;
      }

      const profile = await shop.getCurrentProfile();
      if (version !== accessCheckVersion || redirecting) return;
      if (profile?.role === "customer") {
        redirectTo("customer.html");
        return;
      }
      if (profile?.role !== "admin") {
        showAccessGate("Access denied: Supabase could not verify an administrator role for this account.");
        return;
      }

      accessGate.hidden = true;
      adminLayout.hidden = false;
      if (!dashboardInitialized) {
        dashboardInitialized = true;
        initializeAdminDashboard();
      }
    } catch (error) {
      console.error("Could not verify administrator access.", error);
      showAccessGate(`Access denied: administrator role verification failed. ${error.message}`);
    }
  }

  if (!adminLayout || !accessGate || !accessMessage) return;
  if (!shop) {
    showAccessGate("Access denied: the Supabase client could not be loaded.");
    return;
  }

  try {
    shop.onAuthStateChange((event, session) => {
      if (!["INITIAL_SESSION", "SIGNED_IN", "SIGNED_OUT", "TOKEN_REFRESHED", "USER_UPDATED"].includes(event)) {
        return;
      }
      const version = ++accessCheckVersion;
      if (event === "SIGNED_OUT") {
        showAccessGate("Your session has ended. Redirecting to sign in…");
        redirectTo("index.html?auth=1&return=admin.html");
        return;
      }
      showAccessGate("Verifying your Supabase session and administrator role…");
      verifyAdminAccess(event, session, version);
    });
  } catch (error) {
    showAccessGate(`Access denied: Supabase authentication is unavailable. ${error.message}`);
  }

  function initializeAdminDashboard() {
  const sidebar = document.getElementById("adminSidebar");
  const menuToggle = document.getElementById("adminMenuToggle");
  const sidebarOverlay = document.getElementById("adminSidebarOverlay");
  const navigationItems = document.querySelectorAll(".admin-nav-item");
  const pages = document.querySelectorAll(".admin-page");
  const pageTitle = document.getElementById("adminPageTitle");
  const mobileViewport = window.matchMedia("(max-width: 760px)");

  if (!sidebar || !menuToggle || !sidebarOverlay) return;

  function setSidebarOpen(open) {
    const isOpen = open && mobileViewport.matches;
    sidebar.classList.toggle("open", isOpen);
    sidebarOverlay.classList.toggle("active", isOpen);
    sidebar.setAttribute("aria-hidden", String(mobileViewport.matches && !isOpen));
    sidebarOverlay.setAttribute("aria-hidden", String(!isOpen));
    menuToggle.setAttribute("aria-expanded", String(isOpen));
    menuToggle.setAttribute("aria-label", isOpen ? "Close navigation" : "Open navigation");
    menuToggle.textContent = isOpen ? "×" : "☰";
    document.body.classList.toggle("admin-menu-open", isOpen);
  }

  menuToggle.addEventListener("click", () => {
    setSidebarOpen(!sidebar.classList.contains("open"));
  });
  sidebarOverlay.addEventListener("click", () => {
    setSidebarOpen(false);
    menuToggle.focus();
  });

  navigationItems.forEach(item => {
    item.addEventListener("click", () => {
      const selectedPage = document.getElementById(item.dataset.page);
      if (!selectedPage) return;

      navigationItems.forEach(navigationItem => {
        const isCurrent = navigationItem === item;
        navigationItem.classList.toggle("active", isCurrent);
        if (isCurrent) navigationItem.setAttribute("aria-current", "page");
        else navigationItem.removeAttribute("aria-current");
      });
      pages.forEach(page => page.classList.toggle("active", page === selectedPage));

      if (pageTitle) {
        pageTitle.textContent = item.textContent.trim();
        pageTitle.focus({ preventScroll: true });
      }
      setSidebarOpen(false);
    });
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && sidebar.classList.contains("open")) {
      setSidebarOpen(false);
      menuToggle.focus();
    }
  });
  window.addEventListener("resize", () => {
    if (!mobileViewport.matches) setSidebarOpen(false);
  });
  setSidebarOpen(false);

  if (!shop) throw new Error("The shared AUREA shop data script did not load.");

  document.getElementById("adminLogout").addEventListener("click", async () => {
    try {
      await shop.signOut();
      redirectTo("index.html?auth=1");
    } catch (error) {
      showSettingsMessage(error.message, true);
    }
  });

  const settingsForm = document.getElementById("companySettingsForm");
  const settingsMessage = document.getElementById("settingsMessage");
  const adminActionMessage = document.getElementById("adminActionMessage");
  const accessNotice = document.getElementById("settingsAccessNotice");
  const applyButton = document.getElementById("applySettingsButton");
  const resetButton = document.getElementById("resetSettingsButton");
  const logoUpload = document.getElementById("companyLogoUpload");
  const headerUpload = document.getElementById("headerImageUpload");
  const logoPreview = document.getElementById("companyLogoPreview");
  const headerPreview = document.getElementById("headerImagePreview");
  const newProductForm = document.getElementById("adminNewProductForm");
  const toggleNewProductForm = document.getElementById("toggleNewProductForm");
  const newProductImageInput = newProductForm.querySelector('[name="image"]');
  const newProductImagePreviewWrap = document.getElementById("newProductImagePreviewWrap");
  const newProductImagePreview = document.getElementById("newProductImagePreview");
  const newProductImageFilename = document.getElementById("newProductImageFilename");
  const newProductImageProgress = document.getElementById("newProductImageProgress");
  const newProductImageStatus = document.getElementById("newProductImageStatus");
  const pendingImageFiles = {};
  const pendingProductImages = new Map();
  const productImageTypes = ["image/jpeg", "image/png", "image/webp"];
  const maximumImageSize = 1024 * 1024;
  const maximumProductImageSize = 5 * 1024 * 1024;
  let newProductPreviewUrl = "";
  let isAdmin = false;

  function showSettingsMessage(message, isError = false) {
    settingsMessage.textContent = message;
    settingsMessage.classList.toggle("error", isError);
    adminActionMessage.textContent = message;
    adminActionMessage.classList.toggle("error", isError);
  }

  function validateProductImage(file) {
    if (!file || !productImageTypes.includes(file.type)) {
      throw new Error("Choose a JPG, JPEG, PNG or WEBP product image.");
    }
    if (file.size <= 0 || file.size > maximumProductImageSize) {
      throw new Error("Product images must be larger than 0 bytes and no larger than 5 MB.");
    }
  }

  function updateUploadProgress(progress, status, percent) {
    progress.hidden = false;
    progress.value = percent;
    status.textContent = percent >= 100
      ? "Upload complete."
      : percent === 0
        ? "Preparing upload…"
        : `Uploading… ${percent}%`;
    status.classList.remove("upload-error");
  }

  function displayNewProductImage(file) {
    if (newProductPreviewUrl) URL.revokeObjectURL(newProductPreviewUrl);
    newProductPreviewUrl = URL.createObjectURL(file);
    newProductImagePreview.src = newProductPreviewUrl;
    newProductImageFilename.textContent = file.name;
    newProductImageStatus.textContent = "Preview ready. Create the product to upload this image.";
    newProductImageStatus.classList.remove("upload-error");
    newProductImageProgress.hidden = true;
    newProductImagePreviewWrap.hidden = false;
  }

  function clearNewProductImagePreview() {
    if (newProductPreviewUrl) URL.revokeObjectURL(newProductPreviewUrl);
    newProductPreviewUrl = "";
    newProductImagePreview.removeAttribute("src");
    newProductImageFilename.textContent = "";
    newProductImageStatus.textContent = "";
    newProductImageStatus.classList.remove("upload-error");
    newProductImageProgress.hidden = true;
    newProductImageProgress.value = 0;
    newProductImagePreviewWrap.hidden = true;
  }

  newProductImageInput.addEventListener("change", () => {
    const file = newProductImageInput.files?.[0];
    if (!file) {
      clearNewProductImagePreview();
      return;
    }
    try {
      validateProductImage(file);
      displayNewProductImage(file);
    } catch (error) {
      newProductImageInput.value = "";
      clearNewProductImagePreview();
      newProductImageStatus.textContent = error.message;
      newProductImageStatus.classList.add("upload-error");
      newProductImagePreviewWrap.hidden = false;
    }
  });

  function setFormValues(settings) {
    Array.from(settingsForm.elements).forEach(input => {
      if (input.type === "file") {
        input.value = "";
        return;
      }
      if (!input.name) return;
      if (input.type === "checkbox") input.checked = Boolean(settings[input.name]);
      else input.value = settings[input.name] ?? "";
    });

    delete pendingImageFiles.companyLogo;
    delete pendingImageFiles.headerImage;
    logoPreview.src = settings.companyLogo || "";
    headerPreview.src = settings.headerImage || "";
    logoPreview.hidden = !settings.companyLogo;
    headerPreview.hidden = !settings.headerImage;
  }

  function updateAccessControls() {
    settingsForm.querySelectorAll("input,textarea,select,button").forEach(control => {
      if (control.type !== "button" && control.type !== "submit" && control.id !== "resetSettingsButton") {
        control.disabled = !isAdmin;
      }
    });
    applyButton.disabled = !isAdmin;
    resetButton.disabled = !isAdmin;
    toggleNewProductForm.disabled = !isAdmin;
    settingsForm.querySelector('[type="submit"]').disabled = !isAdmin;
  }

  async function loadSettings() {
    setFormValues(shop.getSettings());
    if (!shop.isBackendConfigured()) {
      isAdmin = false;
      updateAccessControls();
      accessNotice.textContent = shop.backendError();
      showSettingsMessage("Showing defaults only. Configure Supabase and run the SQL migration to enable settings.");
      return;
    }

    try {
      await shop.loadSettings();
      const profile = await shop.getCurrentProfile();
      isAdmin = profile?.role === "admin";
      setFormValues(shop.getSettings());
      shop.applySettings();
      updateAccessControls();
      accessNotice.textContent = isAdmin
        ? `Signed in as administrator (${profile.email}).`
        : "Company settings are public to read. Sign in with an administrator account to edit them.";
      showSettingsMessage("");
      if (isAdmin) {
        await Promise.all([loadAdminOrders(), loadAdminProducts()]);
      }
    } catch (error) {
      isAdmin = false;
      updateAccessControls();
      accessNotice.textContent = "Supabase settings could not be verified.";
      showSettingsMessage(error.message, true);
    }
  }

  function readFormSettings() {
    const settings = shop.getSettings();
    Array.from(settingsForm.elements).forEach(input => {
      if (!input.name) return;
      settings[input.name] = input.type === "checkbox"
        ? input.checked
        : input.type === "number"
          ? Number(input.value)
          : input.value.trim();
    });
    settings.currency = settings.currency.toUpperCase();
    if (!Number.isFinite(settings.deliveryFee) || settings.deliveryFee < 0 ||
      !Number.isFinite(settings.freeDeliveryMinimum) || settings.freeDeliveryMinimum < 0) {
      throw new Error("Delivery amounts must be valid non-negative numbers.");
    }

    try {
      new Intl.DateTimeFormat(settings.language, { timeZone: settings.timezone });
      new Intl.NumberFormat(settings.language, {
        style: "currency",
        currency: settings.currency
      });
    } catch {
      throw new Error("Enter a valid currency code, language and timezone, such as NGN, en and Africa/Lagos.");
    }

    ["instagramUrl", "facebookUrl", "tiktokUrl", "xUrl"].forEach(field => {
      if (!settings[field]) return;
      const url = new URL(settings[field]);
      if (!["http:", "https:"].includes(url.protocol)) {
        throw new Error("Social media links must use http or https.");
      }
    });
    return settings;
  }

  async function saveSettings(message) {
    if (!isAdmin) {
      showSettingsMessage("Sign in as an authorized administrator before saving settings.", true);
      return;
    }
    if (!settingsForm.reportValidity()) return;
    try {
      const settings = readFormSettings();
      if (pendingImageFiles.companyLogo) {
        settings.companyLogo = await shop.uploadCompanyImage(
          pendingImageFiles.companyLogo,
          "logo"
        );
      }
      if (pendingImageFiles.headerImage) {
        settings.headerImage = await shop.uploadCompanyImage(
          pendingImageFiles.headerImage,
          "header"
        );
      }
      await shop.saveSettings(settings);
      setFormValues(shop.getSettings());
      shop.applySettings();
      showSettingsMessage(message);
    } catch (error) {
      console.error("Could not save company settings.", error);
      showSettingsMessage(error.message, true);
    }
  }

  function handleImageUpload(input, field, preview) {
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (!file) return;

      if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
        input.value = "";
        showSettingsMessage("Choose a PNG, JPEG or WebP image.", true);
        return;
      }
      if (file.size > maximumImageSize) {
        input.value = "";
        showSettingsMessage("Each uploaded image must be 1 MB or smaller.", true);
        return;
      }

      pendingImageFiles[field] = file;
      const reader = new FileReader();
      reader.addEventListener("load", () => {
        if (typeof reader.result !== "string") {
          showSettingsMessage("The selected image could not be read.", true);
          return;
        }
        preview.src = reader.result;
        preview.hidden = false;
        showSettingsMessage("Image preview updated. Save or apply settings to keep it.");
      });
      reader.addEventListener("error", () => {
        showSettingsMessage("The selected image could not be read.", true);
      });
      reader.readAsDataURL(file);
    });
  }

  settingsForm.addEventListener("submit", event => {
    event.preventDefault();
    saveSettings("Company settings saved to Supabase and applied.");
  });
  applyButton.addEventListener("click", () => {
    saveSettings("Company settings applied and saved to Supabase.");
  });
  resetButton.addEventListener("click", () => {
    if (!isAdmin) return;
    shop.resetSettings().then(settings => {
      setFormValues(settings);
      shop.applySettings();
      showSettingsMessage("Default company settings restored in Supabase and applied.");
    }).catch(error => {
      console.error("Could not reset company settings.", error);
      showSettingsMessage(error.message, true);
    });
  });

  handleImageUpload(logoUpload, "companyLogo", logoPreview);
  handleImageUpload(headerUpload, "headerImage", headerPreview);
  toggleNewProductForm.addEventListener("click", () => {
    newProductForm.hidden = !newProductForm.hidden;
  });
  document.getElementById("cancelNewProduct").addEventListener("click", () => {
    newProductForm.reset();
    clearNewProductImagePreview();
    newProductForm.hidden = true;
  });
  newProductForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (!isAdmin || !newProductForm.reportValidity()) return;
    const formData = new FormData(newProductForm);
    const formControls = newProductForm.querySelectorAll("input,textarea,button");
    formControls.forEach(control => {
      control.disabled = true;
    });
    newProductImageProgress.hidden = false;
    newProductImageProgress.value = 0;
    newProductImageStatus.textContent = "Preparing upload…";
    newProductImageStatus.classList.remove("upload-error");
    try {
      await shop.createProduct({
        name: formData.get("name"),
        description: formData.get("description"),
        price: formData.get("price"),
        imageFile: formData.get("image"),
        tag: formData.get("tag"),
        sizes: String(formData.get("sizes")).split(","),
        inventory: formData.get("inventory")
      }, percent => updateUploadProgress(
        newProductImageProgress,
        newProductImageStatus,
        percent
      ));
      await loadAdminProducts();
      newProductForm.reset();
      clearNewProductImagePreview();
      newProductForm.hidden = true;
      showSettingsMessage("Product created and published to Supabase.");
    } catch (error) {
      newProductImageStatus.textContent = error.message;
      newProductImageStatus.classList.add("upload-error");
      showSettingsMessage(error.message, true);
    } finally {
      formControls.forEach(control => {
        control.disabled = false;
      });
    }
  });
  updateAccessControls();
  loadSettings();

  async function loadAdminOrders() {
    const ordersBody = document.getElementById("adminOrdersBody");
    const dashboardOrdersBody = document.querySelector("#dashboard .admin-table tbody");
    try {
      const orders = await shop.loadAdminOrders();
      renderAdminOrders(ordersBody, orders);
      renderAdminOrders(dashboardOrdersBody, orders.slice(0, 5), true);
    } catch (error) {
      ordersBody.innerHTML = `<tr><td colspan="5" class="empty-table">${escapeHTML(error.message)}</td></tr>`;
    }
  }

  async function loadAdminProducts() {
    try {
      const products = await shop.loadAdminProducts();
      renderAdminProducts(document.getElementById("adminProductsBody"), products);
      renderAdminInventory(document.getElementById("adminInventoryBody"), products);
    } catch (error) {
      const message = escapeHTML(error.message);
      ["adminProductsBody", "adminInventoryBody"].forEach(id => {
        const body = document.getElementById(id);
        const colspan = id === "adminProductsBody" ? 6 : 3;
        if (body) body.innerHTML = `<tr><td colspan="${colspan}" class="empty-table">${message}</td></tr>`;
      });
    }
  }

  function renderAdminProducts(tableBody, products) {
    if (!tableBody) return;
    pendingProductImages.forEach(pending => URL.revokeObjectURL(pending.previewUrl));
    pendingProductImages.clear();
    if (!products.length) {
      tableBody.innerHTML = '<tr><td colspan="6" class="empty-table">No products found.</td></tr>';
      return;
    }
    tableBody.innerHTML = products.map(product => `
      <tr data-product-row="${escapeHTML(product.id)}">
        <td>
          <div class="admin-product-cell">
            <img class="admin-product-image" src="${escapeHTML(product.image || shop.productPlaceholder)}" alt="${escapeHTML(product.name)}" data-product-image data-original-src="${escapeHTML(product.image || shop.productPlaceholder)}">
            <div class="admin-product-details">
              <strong>${escapeHTML(product.name)}</strong>
              <small>${escapeHTML(product.image ? product.image.split(/[?#]/)[0].split("/").pop() : "No image")}</small>
              <label class="admin-product-image-picker">Replace image
                <input type="file" data-product-image-file accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" aria-label="Replace image for ${escapeHTML(product.name)}">
                <small data-product-image-filename>Choose JPG, PNG or WEBP up to 5 MB.</small>
                <progress data-product-image-progress max="100" value="0" hidden></progress>
                <small data-product-image-status role="status" aria-live="polite"></small>
              </label>
            </div>
          </div>
        </td>
        <td><input type="number" min="0" step="0.01" value="${product.price}" data-product-price aria-label="Price for ${escapeHTML(product.name)}"></td>
        <td>${product.inventory}</td>
        <td><span class="product-status ${product.isActive ? "" : "inactive"}">${product.isActive ? "Active" : "Delisted"}</span></td>
        <td><button type="button" class="admin-primary-button admin-product-save" data-save-product>Save</button></td>
        <td>
          <div class="admin-product-actions">
            <button type="button" class="admin-primary-button secondary" data-toggle-product>${product.isActive ? "Delist" : "Restore"}</button>
            <button type="button" class="admin-primary-button danger" data-delete-product data-product-name="${escapeHTML(product.name)}">Delete</button>
          </div>
        </td>
      </tr>
    `).join("");
    shop.handleProductImageErrors(tableBody);
  }

  function renderAdminInventory(tableBody, products) {
    if (!tableBody) return;
    if (!products.length) {
      tableBody.innerHTML = '<tr><td colspan="3" class="empty-table">No products found.</td></tr>';
      return;
    }
    tableBody.innerHTML = products.map(product => `
      <tr data-product-row="${escapeHTML(product.id)}">
        <td>${escapeHTML(product.name)}</td>
        <td><input type="number" min="0" step="1" value="${product.inventory}" data-product-inventory aria-label="Inventory for ${escapeHTML(product.name)}"></td>
        <td><button type="button" class="admin-primary-button" data-save-inventory>Save</button></td>
      </tr>
    `).join("");
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
    })[character]);
  }

  function renderAdminOrders(tableBody, orders, dashboard = false) {
    if (!tableBody) return;
    if (!orders.length) {
      tableBody.innerHTML = `<tr><td colspan="${dashboard ? 5 : 5}" class="empty-table">No orders yet.</td></tr>`;
      return;
    }
    tableBody.innerHTML = orders.map(order => `
      <tr>
        <td>${escapeHTML(order.orderNumber)}</td>
        <td>${escapeHTML(order.customer.name)}<small>${escapeHTML(order.customer.email)}</small></td>
        <td>${escapeHTML(formatAdminDate(order.placedAt))}</td>
        <td>${shop.formatOrderPrice(order, order.total)}</td>
        <td>${dashboard
          ? escapeHTML(order.deliveryStatus)
          : `<select data-order-status="${escapeHTML(order.id)}">
              ${["Awaiting store confirmation", "Processing", "Dispatched", "Delivered", "Cancelled"].map(status => `
                <option value="${status}" ${status === order.deliveryStatus ? "selected" : ""}>${status}</option>
              `).join("")}
            </select>`}
        </td>
      </tr>
    `).join("");
  }

  function formatAdminDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "Date unavailable";
    const settings = shop.getSettings();
    return new Intl.DateTimeFormat(settings.language || "en", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: settings.timezone || "Africa/Lagos"
    }).format(date);
  }

  document.getElementById("adminOrdersBody").addEventListener("change", async event => {
    const select = event.target.closest("[data-order-status]");
    if (!select) return;
    try {
      await shop.updateOrderStatus(select.dataset.orderStatus, select.value);
      showSettingsMessage("Order status updated.");
      await loadAdminOrders();
    } catch (error) {
      showSettingsMessage(error.message, true);
      loadAdminOrders();
    }
  });

  const adminProductsBody = document.getElementById("adminProductsBody");

  adminProductsBody.addEventListener("change", event => {
    const input = event.target.closest("[data-product-image-file]");
    if (!input) return;
    const row = input.closest("[data-product-row]");
    const productId = row.dataset.productRow;
    const image = row.querySelector("[data-product-image]");
    const filename = row.querySelector("[data-product-image-filename]");
    const status = row.querySelector("[data-product-image-status]");
    const progress = row.querySelector("[data-product-image-progress]");
    const pending = pendingProductImages.get(productId);
    if (pending) URL.revokeObjectURL(pending.previewUrl);
    pendingProductImages.delete(productId);
    progress.hidden = true;
    status.classList.remove("upload-error");

    const file = input.files?.[0];
    if (!file) return;
    try {
      validateProductImage(file);
      const previewUrl = URL.createObjectURL(file);
      pendingProductImages.set(productId, { file, previewUrl });
      image.dataset.productImageFallback = "false";
      image.src = previewUrl;
      filename.textContent = file.name;
      status.textContent = "Preview ready. Save this product to upload and apply it.";
      shop.handleProductImageErrors(row);
    } catch (error) {
      input.value = "";
      image.dataset.productImageFallback = "false";
      image.src = image.dataset.originalSrc || shop.productPlaceholder;
      filename.textContent = "Choose JPG, PNG or WEBP up to 5 MB.";
      status.textContent = error.message;
      status.classList.add("upload-error");
    }
  });

  adminProductsBody.addEventListener("click", async event => {
    const button = event.target.closest("button");
    if (!button) return;
    const row = button.closest("[data-product-row]");
    if (!row) return;
    const productId = row.dataset.productRow;

    if (button.matches("[data-save-product]")) {
      const pending = pendingProductImages.get(productId);
      const progress = row.querySelector("[data-product-image-progress]");
      const status = row.querySelector("[data-product-image-status]");
      const filename = row.querySelector("[data-product-image-filename]");
      const image = row.querySelector("[data-product-image]");
      const input = row.querySelector("[data-product-image-file]");
      const changes = {
        price: row.querySelector("[data-product-price]").value
      };
      if (pending) changes.imageFile = pending.file;
      button.disabled = true;
      input.disabled = true;
      try {
        const savedChanges = await shop.updateProduct(productId, changes, percent => {
          updateUploadProgress(progress, status, percent);
        });
        if (pending) {
          URL.revokeObjectURL(pending.previewUrl);
          pendingProductImages.delete(productId);
          input.value = "";
          const imageUrl = savedChanges.image || image.dataset.originalSrc || shop.productPlaceholder;
          image.dataset.originalSrc = imageUrl;
          image.dataset.productImageFallback = "false";
          image.src = imageUrl;
          filename.textContent = pending.file.name;
          status.textContent = "Product image saved.";
          shop.handleProductImageErrors(row);
        }
        showSettingsMessage("Product updated.");
      } catch (error) {
        status.textContent = error.message;
        status.classList.add("upload-error");
        showSettingsMessage(error.message, true);
      } finally {
        button.disabled = false;
        input.disabled = false;
      }
      return;
    }

    if (button.matches("[data-toggle-product]")) {
      const isActive = button.textContent.trim() === "Delist";
      button.disabled = true;
      try {
        await shop.updateProduct(productId, { isActive: !isActive });
        row.querySelector(".product-status").textContent = isActive ? "Delisted" : "Active";
        row.querySelector(".product-status").classList.toggle("inactive", isActive);
        button.textContent = isActive ? "Restore" : "Delist";
        showSettingsMessage(isActive
          ? "Product delisted. Its image, stock and order history were preserved."
          : "Product restored to the storefront.");
      } catch (error) {
        showSettingsMessage(error.message, true);
      } finally {
        button.disabled = false;
      }
      return;
    }

    if (button.matches("[data-delete-product]")) {
      const productName = button.dataset.productName;
      if (!window.confirm(
        `Permanently delete "${productName}"? Products with order history cannot be deleted; delist them instead.`
      )) return;
      button.disabled = true;
      try {
        const result = await shop.deleteProduct(productId);
        await loadAdminProducts();
        const imageNote = result.imageCleanup === "shared"
          ? " Its shared image was retained."
          : result.imageCleanup === "retained"
            ? " Its image was retained because it is not a product-owned Storage image."
            : result.imageCleanup === "error"
              ? ` The product was deleted, but image cleanup failed: ${result.cleanupError}`
              : " Its unused Storage image was removed.";
        showSettingsMessage(`Product deleted.${imageNote}`, result.imageCleanup === "error");
      } catch (error) {
        showSettingsMessage(error.message, true);
      } finally {
        button.disabled = false;
      }
    }
  });

  document.getElementById("adminInventoryBody").addEventListener("click", async event => {
    const button = event.target.closest("[data-save-inventory]");
    if (!button) return;
    const row = button.closest("[data-product-row]");
    try {
      await shop.updateProduct(row.dataset.productRow, {
        inventory: row.querySelector("[data-product-inventory]").value
      });
      showSettingsMessage("Inventory updated.");
      await loadAdminProducts();
    } catch (error) {
      showSettingsMessage(error.message, true);
    }
  });
  }
});
