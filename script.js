document.addEventListener("DOMContentLoaded", () => {

  const shop = window.AureaShop;

  if (!shop) {
    throw new Error("The shared AUREA shop data script did not load.");
  }

  // ==========================================
  // PRODUCT DATA
  // ==========================================

  let products = shop.products;

  // ==========================================
  // STORY GALLERY DATA
  // ==========================================

  const galleryImages = [
    {
      image: "assets/story/african-chic.jpeg",
      alt: "African chic fashion inspiration"
    },
    {
      image: "assets/story/african-woman.jpeg",
      alt: "African woman in elegant fashion"
    },
    {
      image: "assets/story/statement-woman.jpeg",
      alt: "Statement fashion inspiration"
    },
    {
      image: "assets/story/confident-woman.jpeg",
      alt: "Confident woman in African-inspired fashion"
    },
    {
      image: "assets/story/styled-woman.jpeg",
      alt: "Contemporary African fashion styling"
    }
  ];

  // ==========================================
  // ELEMENTS
  // ==========================================

  const productGrid = document.getElementById("productGrid");

  const cartButton = document.getElementById("cartButton");
  const cartDrawer = document.getElementById("cartDrawer");
  const cartOverlay = document.getElementById("cartOverlay");
  const closeCartButton = document.getElementById("closeCart");

  const cartItemsContainer = document.getElementById("cartItems");
  const cartCount = document.getElementById("cartCount");
  const cartSubtotal = document.getElementById("cartSubtotal");

  const accountButton = document.getElementById("accountButton");
  const accountModal = document.getElementById("accountModal");
  const closeAccountButton = document.getElementById("closeAccount");

  const menuToggle = document.getElementById("menuToggle");
  const mainNav = document.getElementById("mainNav");

  const checkoutButton = document.getElementById("checkoutButton");

  const toast = document.getElementById("toast");
  const storeClosedNotice = document.getElementById("storeClosedNotice");
  const supabaseStatusNotice = document.getElementById("supabaseStatusNotice");

  // ==========================================
  // SAFE ELEMENT CHECK
  // ==========================================

  function elementExists(element) {
    return element !== null && element !== undefined;
  }

  // ==========================================
  // STORAGE
  // ==========================================

  let cart = [];

  // ==========================================
  // CURRENCY FORMAT
  // ==========================================

  function formatPrice(amount) {
    return shop.formatPrice(amount);
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "\"": "&quot;",
      "'": "&#39;"
    })[character]);
  }

  // ==========================================
  // TOAST MESSAGE
  // ==========================================

  let toastTimeout;

  function showToast(message) {
    if (!elementExists(toast)) return;

    toast.textContent = message;
    toast.classList.add("active");

    clearTimeout(toastTimeout);

    toastTimeout = setTimeout(() => {
      toast.classList.remove("active");
    }, 2500);
  }

  // ==========================================
  // IMAGE ERROR HANDLING
  // ==========================================

  function handleImageErrors(container) {
    if (!elementExists(container)) return;
    shop.handleProductImageErrors(container);

    container.querySelectorAll("img:not([data-product-image])").forEach(image => {
      image.addEventListener("error", () => {
        image.classList.add("image-error");
        image.style.display = "none";
      });
    });
  }

  // ==========================================
  // RENDER PRODUCTS
  // ==========================================

  function renderProducts() {
    if (!elementExists(productGrid)) return;
    const storeClosed = shop.getSettings().storeStatus === "Closed";
    productGrid.innerHTML = products.map(product => `
      <article class="product-card">

        <div class="product-image">

          <img
            src="${escapeHTML(product.image || shop.productPlaceholder)}"
            alt="${escapeHTML(product.name)}"
            data-product-image
            loading="lazy"
          >

          <span class="product-tag">
            ${escapeHTML(product.tag)}
          </span>

        </div>

        <div class="product-info">

          <h3>${escapeHTML(product.name)}</h3>

          <p class="product-description">
            ${escapeHTML(product.description)}
          </p>

          <div class="product-variant">
            <label for="productSize${product.id}">Size</label>
            <select
              class="product-size"
              id="productSize${escapeHTML(product.id)}"
              data-product-size="${product.id}"
              aria-label="Choose a size for ${escapeHTML(product.name)}"
            >
              <option value="" selected disabled>Choose size</option>
              ${product.sizes.map(size => `
                <option value="${escapeHTML(size)}">${escapeHTML(size)}</option>
              `).join("")}
            </select>
          </div>

          <div class="product-bottom">

            <span class="product-price">
              ${formatPrice(product.price)}
            </span>

            <button
              class="add-to-cart"
              data-product-id="${escapeHTML(product.id)}"
              ${(storeClosed || Number(product.inventory) === 0) ? "disabled" : ""}
            >
              ${storeClosed ? "Store Closed" : Number(product.inventory) === 0 ? "Sold Out" : "Add to Cart"}
            </button>

          </div>

        </div>

      </article>
    `).join("");

    handleImageErrors(productGrid);
  }

  // ==========================================
  // RENDER STORY GALLERY
  // ==========================================

  function renderGallery() {

    const galleryContainer =
      document.getElementById("storyGallery");

    if (!elementExists(galleryContainer)) return;

    galleryContainer.innerHTML = galleryImages.map(item => `
      <div class="story-gallery-item">

        <img
          src="${item.image}"
          alt="${item.alt}"
          loading="lazy"
        >

      </div>
    `).join("");

    handleImageErrors(galleryContainer);
  }

  // ==========================================
  // SAVE CART
  // ==========================================

  async function persistCart(nextCart) {
    try {
      await shop.saveCart(nextCart);
      cart = nextCart;
      renderCart();
      return true;
    } catch (error) {
      console.error("Could not save the cart.", error);
      showToast(error.message);
      return false;
    }
  }

  // ==========================================
  // ADD TO CART
  // ==========================================

  async function addToCart(productId, size) {

    if (shop.getSettings().storeStatus === "Closed") {
      showToast("The store is currently closed and cannot accept orders.");
      return;
    }

    const product = shop.getProduct(productId);

    if (!product) return;
    if (Number(product.inventory) === 0) {
      showToast("This item is currently out of stock.");
      return;
    }
    if (!product.sizes.includes(size)) {
      showToast("Choose a size before adding this item to your cart.");
      return;
    }

    const existingItem = cart.find(
      item => item.id === product.id && item.size === size
    );
    let nextCart;

    if (existingItem) {
      nextCart = cart.map(item => (
        item === existingItem
          ? { ...item, quantity: item.quantity + 1 }
          : item
      ));
    } else {
      nextCart = [...cart, {
        id: product.id,
        size,
        quantity: 1
      }];
    }

    if (await persistCart(nextCart)) {
      showToast(`${product.name} (${size}) added to your cart.`);
    }
  }

  // ==========================================
  // REMOVE FROM CART
  // ==========================================

  async function removeFromCart(productId, size) {
    return persistCart(cart.filter(
      item => item.id !== productId || item.size !== size
    ));
  }

  // ==========================================
  // CHANGE QUANTITY
  // ==========================================

  async function changeQuantity(productId, size, change) {

    const item = cart.find(
      cartItem => cartItem.id === productId && cartItem.size === size
    );

    if (!item) return;

    const nextQuantity = item.quantity + change;
    const nextCart = nextQuantity <= 0
      ? cart.filter(cartItem => cartItem !== item)
      : cart.map(cartItem => (
        cartItem === item
          ? { ...cartItem, quantity: nextQuantity }
          : cartItem
      ));

    await persistCart(nextCart);
  }

  // ==========================================
  // RENDER CART
  // ==========================================

  function renderCart() {

    if (!elementExists(cartItemsContainer)) return;

    let totalItems = 0;
    let subtotal = 0;

    cart.forEach(item => {

      const product = shop.getProduct(item.id);

      totalItems += item.quantity;
      if (!product) return;

      subtotal += product.price * item.quantity;
    });

    if (elementExists(cartCount)) {
      cartCount.textContent = totalItems;
    }

    if (elementExists(cartSubtotal)) {
      cartSubtotal.textContent = formatPrice(subtotal);
    }

    if (cart.length === 0) {

      cartItemsContainer.innerHTML = `
        <div class="empty-cart">
          Your cart is currently empty.<br>
          Discover your favourite AUREA pieces.
        </div>
      `;

      return;
    }

    cartItemsContainer.innerHTML = cart.map(item => {

      const product = shop.getProduct(item.id);

      if (!product) {
        return `
          <div class="cart-item cart-item-unavailable">
            <img src="${escapeHTML(shop.productPlaceholder)}" alt="Product image unavailable" data-product-image>
            <div>
              <h3>Unavailable product</h3>
              <p>This product was delisted or removed. Remove it before checkout.</p>
              <button class="remove-item" data-action="remove" data-id="${escapeHTML(item.id)}" data-size="${escapeHTML(item.size)}">Remove</button>
            </div>
          </div>
        `;
      }

      return `
        <div class="cart-item">

          <img
            src="${escapeHTML(product.image || shop.productPlaceholder)}"
            alt="${escapeHTML(product.name)}"
            data-product-image
          >

          <div>

            <h3>${product.name}</h3>

            <p class="cart-item-price">
              ${formatPrice(product.price)} each
            </p>

            <label class="cart-item-variant">
              Size:
              <select data-cart-size="${escapeHTML(product.id)}" data-current-size="${escapeHTML(item.size)}" aria-label="Change size for ${escapeHTML(product.name)}">
                <option value="" disabled ${product.sizes.includes(item.size) ? "" : "selected"}>Choose size</option>
                ${product.sizes.map(size => `
                  <option value="${escapeHTML(size)}" ${size === item.size ? "selected" : ""}>${escapeHTML(size)}</option>
                `).join("")}
              </select>
            </label>

            <p class="cart-item-subtotal">
              Subtotal: ${formatPrice(product.price * item.quantity)}
            </p>

            <div class="cart-item-controls">

              <button
                class="quantity-button"
                data-action="decrease"
                data-id="${product.id}"
                data-size="${escapeHTML(item.size)}"
                aria-label="Decrease quantity"
              >
                −
              </button>

              <span>${item.quantity}</span>

              <button
                class="quantity-button"
                data-action="increase"
                data-id="${product.id}"
                data-size="${escapeHTML(item.size)}"
                aria-label="Increase quantity"
              >
                +
              </button>

              <button
                class="remove-item"
                data-action="remove"
                data-id="${product.id}"
                data-size="${escapeHTML(item.size)}"
              >
                Remove
              </button>

            </div>

          </div>

        </div>
      `;

    }).join("");

    handleImageErrors(cartItemsContainer);
  }

  // ==========================================
  // OPEN AND CLOSE CART
  // ==========================================

  function openCart() {
    if (!elementExists(cartDrawer)) return;

    cartDrawer.classList.add("active");

    if (elementExists(cartOverlay)) {
      cartOverlay.classList.add("active");
    }

    document.body.style.overflow = "hidden";
  }

  function closeCart() {

    if (elementExists(cartDrawer)) {
      cartDrawer.classList.remove("active");
    }

    if (elementExists(cartOverlay)) {
      cartOverlay.classList.remove("active");
    }

    document.body.style.overflow = "";
  }

  if (elementExists(cartButton)) {
    cartButton.addEventListener("click", openCart);
  }

  if (elementExists(closeCartButton)) {
    closeCartButton.addEventListener("click", closeCart);
  }

  if (elementExists(cartOverlay)) {
    cartOverlay.addEventListener("click", closeCart);
  }

  // ==========================================
  // PRODUCT BUTTON EVENTS
  // ==========================================

  if (elementExists(productGrid)) {
    productGrid.addEventListener("click", async event => {

      const button = event.target.closest(".add-to-cart");

      if (!button) return;

      const productId = button.dataset.productId;
      const card = button.closest(".product-card");
      const sizeSelect = card?.querySelector(".product-size");

      await addToCart(productId, sizeSelect?.value);
    });
  }

  // ==========================================
  // CART BUTTON EVENTS
  // ==========================================

  if (elementExists(cartItemsContainer)) {
    cartItemsContainer.addEventListener("click", async event => {

      const button = event.target.closest("button");

      if (!button) return;

      const rawProductId = button.dataset.id;
      const productId = /^\d+$/.test(rawProductId) ? Number(rawProductId) : rawProductId;
      const size = button.dataset.size;
      const action = button.dataset.action;

      if (action === "increase") {
        await changeQuantity(productId, size, 1);
      }

      if (action === "decrease") {
        await changeQuantity(productId, size, -1);
      }

      if (action === "remove") {
        if (await removeFromCart(productId, size)) {
          showToast("Item removed from your cart.");
        }
      }
    });

    cartItemsContainer.addEventListener("change", async event => {
      const select = event.target.closest("[data-cart-size]");
      if (!select || !select.value) return;
      const rawProductId = select.dataset.cartSize;
      const productId = /^\d+$/.test(rawProductId) ? Number(rawProductId) : rawProductId;
      const previousSize = select.dataset.currentSize;
      if (previousSize === select.value) return;
      const existing = cart.find(item => item.id === productId && item.size === select.value);
      let nextCart = cart.map(item => (
        item.id === productId && item.size === previousSize
          ? { ...item, size: select.value, quantity: item.quantity + (existing ? existing.quantity : 0) }
          : item
      ));
      if (existing && existing.size !== previousSize) {
        nextCart = nextCart.filter(item => item !== existing);
      }
      if (await persistCart(nextCart)) showToast("Cart size updated.");
    });
  }

  // ==========================================
  // CHECKOUT
  // ==========================================

  if (elementExists(checkoutButton)) {
    checkoutButton.addEventListener("click", () => {

      if (shop.getSettings().storeStatus === "Closed") {
        showToast("The store is currently closed and cannot accept orders.");
        return;
      }

      if (cart.length === 0) {
        showToast("Your cart is empty.");
        return;
      }

      window.location.href = "checkout.html";
    });
  }

  function applyStoreSettings() {
    const settings = shop.applySettings();
    const closed = settings.storeStatus === "Closed";
    if (storeClosedNotice) storeClosedNotice.hidden = !closed;
    if (checkoutButton) checkoutButton.disabled = closed;
    if (productGrid) renderProducts();
    if (cartItemsContainer) renderCart();
  }

  window.addEventListener("aurea-storage-updated", event => {
    if (event.detail?.key === shop.settingsKey) applyStoreSettings();
    if (event.detail?.key === "aureaCart") {
      cart = shop.getCart();
      renderCart();
    }
  });

  // ==========================================
  // ACCOUNT MODAL
  // ==========================================

  function openAccount() {
    if (!elementExists(accountModal)) return;

    accountModal.classList.add("active");
    accountModal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    document.getElementById("signInEmail")?.focus();
  }

  function closeAccount() {

    if (elementExists(accountModal)) {
      accountModal.classList.remove("active");
      accountModal.setAttribute("aria-hidden", "true");
    }

    document.body.style.overflow = "";
  }

  if (elementExists(accountButton)) {
    accountButton.addEventListener("click", async () => {
      try {
        const user = await shop.getCurrentUser();
        if (user) await redirectAuthenticatedUser();
        else openAccount();
      } catch {
        openAccount();
      }
    });

    if (shop.isBackendConfigured()) {
      try {
        shop.onAuthStateChange((event, session) => {
          if (["INITIAL_SESSION", "SIGNED_IN", "SIGNED_OUT", "TOKEN_REFRESHED", "USER_UPDATED"].includes(event)) {
            accountButton.textContent = session?.user ? "My Account" : "Account";
          }
        });
      } catch (error) {
        console.error("Could not monitor the Supabase session.", error);
      }
    }
  }

  if (elementExists(closeAccountButton)) {
    closeAccountButton.addEventListener("click", closeAccount);
  }

  if (elementExists(accountModal)) {
    accountModal.addEventListener("click", event => {

      if (event.target === accountModal) {
        closeAccount();
      }
    });
  }

  // ==========================================
  // ACCOUNT FORM
  // ==========================================

  const signInForm = document.getElementById("signInForm");
  const createAccountForm = document.getElementById("createAccountForm");
  const resetPasswordForm = document.getElementById("resetPasswordForm");
  const signInTab = document.getElementById("signInTab");
  const createAccountTab = document.getElementById("createAccountTab");
  const createAccountLink = document.getElementById("createAccountLink");
  const signInLink = document.getElementById("signInLink");
  const createAccountPrompt = document.getElementById("createAccountPrompt");
  const signInPrompt = document.getElementById("signInPrompt");
  const accountTitle = document.getElementById("accountTitle");
  const accountMessage = document.getElementById("accountMessage");
  const accountPassword = document.getElementById("accountPassword");
  const confirmPassword = document.getElementById("confirmPassword");

  function showAccountMode(mode) {
    const creatingAccount = mode === "create";
    const resettingPassword = mode === "reset";

    if (
      !elementExists(signInForm) ||
      !elementExists(createAccountForm) ||
      !elementExists(resetPasswordForm)
    ) return;

    signInForm.hidden = creatingAccount || resettingPassword;
    createAccountForm.hidden = !creatingAccount;
    resetPasswordForm.hidden = !resettingPassword;
    signInTab.hidden = resettingPassword;
    createAccountTab.hidden = resettingPassword;
    signInTab?.classList.toggle("active", !creatingAccount && !resettingPassword);
    createAccountTab?.classList.toggle("active", creatingAccount);
    signInTab?.setAttribute("aria-pressed", String(!creatingAccount && !resettingPassword));
    createAccountTab?.setAttribute("aria-pressed", String(creatingAccount));
    createAccountPrompt.hidden = creatingAccount || resettingPassword;
    signInPrompt.hidden = !creatingAccount;
    accountTitle.textContent = resettingPassword
      ? "Reset Password"
      : creatingAccount ? "Create Account" : "Sign In";
    accountMessage.textContent = "";
    accountMessage.classList.remove("error");

    if (elementExists(confirmPassword)) {
      confirmPassword.setCustomValidity("");
    }
  }

  signInTab?.addEventListener("click", () => showAccountMode("sign-in"));
  createAccountTab?.addEventListener("click", () => showAccountMode("create"));
  createAccountLink?.addEventListener("click", () => showAccountMode("create"));
  signInLink?.addEventListener("click", () => showAccountMode("sign-in"));

  confirmPassword?.addEventListener("input", () => {
    confirmPassword.setCustomValidity("");
    accountMessage.textContent = "";
    accountMessage.classList.remove("error");
  });

  function getAuthReturnDestination() {
    const destination = new URLSearchParams(window.location.search).get("return");
    return ["checkout.html", "customer.html"].includes(destination)
      ? destination
      : null;
  }

  async function redirectAuthenticatedUser() {
    const profile = await shop.getCurrentProfile();
    if (profile?.role === "admin") {
      window.location.replace("admin.html");
      return;
    }
    if (profile?.role === "customer") {
      window.location.replace(getAuthReturnDestination() || "customer.html");
      return;
    }
    throw new Error("Your account role could not be verified. Contact the store administrator.");
  }

  async function handleAccountSubmit(form, creatingAccount) {
    form.addEventListener("submit", event => {
      event.preventDefault();
      accountMessage.textContent = "";
      accountMessage.classList.remove("error");

      if (creatingAccount) {
        confirmPassword.setCustomValidity(
          accountPassword.value === confirmPassword.value
            ? ""
            : "Passwords do not match."
        );
      }

      if (!form.checkValidity()) {
        form.reportValidity();
        accountMessage.textContent =
          creatingAccount && confirmPassword.validity.customError
            ? "Passwords do not match. Please enter the same password in both fields."
            : "Please complete all required fields using a valid email and password.";
        accountMessage.classList.add("error");
        return;
      }

      const email = String(new FormData(form).get("email")).trim();
      const password = String(new FormData(form).get("password"));
      const submit = async () => {
        const submitButton = form.querySelector('[type="submit"]');
        submitButton.disabled = true;
        try {
          if (creatingAccount) {
            const result = await shop.signUp(
              email,
              password,
              String(new FormData(form).get("name")).trim()
            );
            accountMessage.textContent = result.session
              ? "Account created. You are signed in."
              : "Account created. Check your email to confirm the address before signing in.";
            if (result.session) {
              await shop.loadCart();
              await redirectAuthenticatedUser();
            }
          } else {
            await shop.signIn(email, password);
            await shop.loadCart();
            accountMessage.textContent = "Signed in successfully.";
            await redirectAuthenticatedUser();
          }
        } catch (error) {
          accountMessage.textContent = error.message;
          accountMessage.classList.add("error");
        } finally {
          submitButton.disabled = false;
        }
      };
      submit();
    });
  }

  if (elementExists(signInForm)) {
    handleAccountSubmit(signInForm, false);
  }

  if (elementExists(createAccountForm)) {
    handleAccountSubmit(createAccountForm, true);
  }

  document.getElementById("resetPasswordButton")?.addEventListener("click", async () => {
    const email = document.getElementById("signInEmail").value.trim();
    const emailInput = document.getElementById("signInEmail");
    if (!emailInput.checkValidity() || !email) {
      accountMessage.textContent = "Enter a valid email address first.";
      accountMessage.classList.add("error");
      emailInput.focus();
      return;
    }
    try {
      const redirectTo = new URL("index.html?auth=1&reset=1", window.location.href).href;
      await shop.sendPasswordReset(email, redirectTo);
      accountMessage.classList.remove("error");
      accountMessage.textContent = "If an account exists for that email, a password reset link has been sent.";
    } catch (error) {
      accountMessage.textContent = error.message;
      accountMessage.classList.add("error");
    }
  });

  resetPasswordForm?.addEventListener("submit", async event => {
    event.preventDefault();
    const password = resetPasswordForm.elements.password.value;
    const confirmation = resetPasswordForm.elements.confirmPassword.value;
    if (!resetPasswordForm.reportValidity()) return;
    if (password !== confirmation) {
      accountMessage.textContent = "The new password and confirmation do not match.";
      accountMessage.classList.add("error");
      return;
    }
    try {
      await shop.updatePassword(password);
      resetPasswordForm.reset();
      showAccountMode("sign-in");
      accountMessage.classList.remove("error");
      accountMessage.textContent = "Password updated. You can now sign in.";
      window.history.replaceState(null, "", window.location.pathname);
    } catch (error) {
      accountMessage.textContent = error.message;
      accountMessage.classList.add("error");
    }
  });

  // ==========================================
  // NEWSLETTER
  // ==========================================

  const newsletterForm = document.getElementById("newsletterForm");
  const newsletterEmail = document.getElementById("newsletterEmail");
  const newsletterMessage = document.getElementById("newsletterMessage");

  if (elementExists(newsletterForm)) {
    newsletterForm.addEventListener("submit", event => {

      event.preventDefault();

      if (!elementExists(newsletterEmail)) return;

      const email = newsletterEmail.value.trim();

      if (!email) return;

      if (elementExists(newsletterMessage)) {
        newsletterMessage.textContent =
          `Thank you for your interest in ${shop.getSettings().companyName}!`;
      }

      newsletterEmail.value = "";
    });
  }

  // ==========================================
  // MOBILE NAVIGATION
  // ==========================================

  if (elementExists(menuToggle) && elementExists(mainNav)) {

    menuToggle.addEventListener("click", () => {
      mainNav.classList.toggle("active");
    });

    mainNav.querySelectorAll("a").forEach(link => {

      link.addEventListener("click", () => {
        mainNav.classList.remove("active");
      });

    });
  }

  // ==========================================
  // ESCAPE KEY
  // ==========================================

  document.addEventListener("keydown", event => {

    if (event.key === "Escape") {
      closeCart();
      closeAccount();

      if (elementExists(mainNav)) {
        mainNav.classList.remove("active");
      }
    }
  });

  // ==========================================
  // CURRENT YEAR
  // ==========================================

  const currentYear = document.getElementById("currentYear");

  if (elementExists(currentYear)) {
    currentYear.textContent = new Date().getFullYear();
  }

  // ==========================================
  // INITIALIZE
  // ==========================================

  renderGallery();

  async function initializeStore() {
    if (!shop.isBackendConfigured()) {
      supabaseStatusNotice.textContent =
        `${shop.backendError()} The storefront is using default company settings and sample products; orders are unavailable until Supabase is configured.`;
      try {
        cart = await shop.loadCart();
      } catch (error) {
        showToast(error.message);
      }
      applyStoreSettings();
      renderCart();
      return;
    }

    try {
      await shop.loadSettings();
      await shop.loadProducts();
      cart = await shop.loadCart();
      supabaseStatusNotice.hidden = true;
    } catch (error) {
      supabaseStatusNotice.textContent = error.message;
      console.error("Could not initialize the Supabase storefront.", error);
    }
    applyStoreSettings();
    renderCart();
  }

  initializeStore();

  if (new URLSearchParams(window.location.search).get("cart") === "1") {
    openCart();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${window.location.hash}`
    );
  }

  const recoveryType = new URLSearchParams(window.location.hash.slice(1)).get("type");
  if (new URLSearchParams(window.location.search).get("auth") === "1" || recoveryType === "recovery") {
    openAccount();
  }
  if (recoveryType === "recovery") showAccountMode("reset");

});