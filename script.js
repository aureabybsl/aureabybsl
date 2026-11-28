document.addEventListener("DOMContentLoaded", () => {

  const shop = window.AureaShop;

  if (!shop) {
    throw new Error("The shared AUREA shop data script did not load.");
  }

  // ==========================================
  // PRODUCT DATA
  // ==========================================

  const products = shop.products;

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
  let cartLoadError = null;

  try {
    cart = shop.getCart();
  } catch (error) {
    cartLoadError = error;
  }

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

  if (cartLoadError) {
    console.error("Could not load the saved cart.", cartLoadError);
    showToast(cartLoadError.message);
  }

  // ==========================================
  // IMAGE ERROR HANDLING
  // ==========================================

  function handleImageErrors(container) {
    if (!elementExists(container)) return;

    container.querySelectorAll("img").forEach(image => {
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

    productGrid.innerHTML = products.map(product => `
      <article class="product-card">

        <div class="product-image">

          <img
            src="${product.image}"
            alt="${product.name}"
            loading="lazy"
          >

          <span class="product-tag">
            ${product.tag}
          </span>

        </div>

        <div class="product-info">

          <h3>${product.name}</h3>

          <p class="product-description">
            ${product.description}
          </p>

          <div class="product-variant">
            <label for="productSize${product.id}">Size</label>
            <select
              class="product-size"
              id="productSize${product.id}"
              data-product-size="${product.id}"
              aria-label="Choose a size for ${product.name}"
            >
              <option value="" selected disabled>Choose size</option>
              ${product.sizes.map(size => `
                <option value="${size}">${size}</option>
              `).join("")}
            </select>
          </div>

          <div class="product-bottom">

            <span class="product-price">
              ${formatPrice(product.price)}
            </span>

            <button
              class="add-to-cart"
              data-product-id="${product.id}"
            >
              Add to Cart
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

  function persistCart(nextCart) {
    try {
      shop.saveCart(nextCart);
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

  function addToCart(productId, size) {

    const product = products.find(item => item.id === productId);

    if (!product) return;
    if (!product.sizes.includes(size)) {
      showToast("Choose a size before adding this item to your cart.");
      return;
    }

    const existingItem = cart.find(
      item => item.id === productId && item.size === size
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

    if (persistCart(nextCart)) {
      showToast(`${product.name} (${size}) added to your cart.`);
    }
  }

  // ==========================================
  // REMOVE FROM CART
  // ==========================================

  function removeFromCart(productId, size) {

    return persistCart(cart.filter(
      item => item.id !== productId || item.size !== size
    ));
  }

  // ==========================================
  // CHANGE QUANTITY
  // ==========================================

  function changeQuantity(productId, size, change) {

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

    persistCart(nextCart);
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

      if (!product) return;

      totalItems += item.quantity;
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

      if (!product) return "";

      return `
        <div class="cart-item">

          <img
            src="${product.image}"
            alt="${product.name}"
          >

          <div>

            <h3>${product.name}</h3>

            <p class="cart-item-price">
              ${formatPrice(product.price)} each
            </p>

            <p class="cart-item-variant">
              Size: ${escapeHTML(item.size)}
            </p>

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
    productGrid.addEventListener("click", event => {

      const button = event.target.closest(".add-to-cart");

      if (!button) return;

      const productId = Number(button.dataset.productId);
      const card = button.closest(".product-card");
      const sizeSelect = card?.querySelector(".product-size");

      addToCart(productId, sizeSelect?.value);
    });
  }

  // ==========================================
  // CART BUTTON EVENTS
  // ==========================================

  if (elementExists(cartItemsContainer)) {
    cartItemsContainer.addEventListener("click", event => {

      const button = event.target.closest("button");

      if (!button) return;

      const productId = Number(button.dataset.id);
      const size = button.dataset.size;
      const action = button.dataset.action;

      if (action === "increase") {
        changeQuantity(productId, size, 1);
      }

      if (action === "decrease") {
        changeQuantity(productId, size, -1);
      }

      if (action === "remove") {
        if (removeFromCart(productId, size)) {
          showToast("Item removed from your cart.");
        }
      }
    });
  }

  // ==========================================
  // CHECKOUT
  // ==========================================

  if (elementExists(checkoutButton)) {
    checkoutButton.addEventListener("click", () => {

      if (cart.length === 0) {
        showToast("Your cart is empty.");
        return;
      }

      window.location.href = "checkout.html";
    });
  }

  window.addEventListener("storage", event => {
    if (event.key !== "aureaCart") return;

    try {
      cart = shop.getCart();
      renderCart();
    } catch (error) {
      console.error("Could not refresh the saved cart.", error);
      showToast(error.message);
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
    accountButton.addEventListener("click", openAccount);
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

    if (
      !elementExists(signInForm) ||
      !elementExists(createAccountForm)
    ) return;

    signInForm.hidden = creatingAccount;
    createAccountForm.hidden = !creatingAccount;
    signInTab?.classList.toggle("active", !creatingAccount);
    createAccountTab?.classList.toggle("active", creatingAccount);
    signInTab?.setAttribute("aria-pressed", String(!creatingAccount));
    createAccountTab?.setAttribute("aria-pressed", String(creatingAccount));
    createAccountPrompt.hidden = creatingAccount;
    signInPrompt.hidden = !creatingAccount;
    accountTitle.textContent = creatingAccount ? "Create Account" : "Sign In";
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

  function handleAccountSubmit(form, creatingAccount) {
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

      accountMessage.textContent = creatingAccount
        ? "Your details are valid, but account creation is not active. Connect an authentication backend to create your account."
        : "Your details are valid, but sign-in is not active. Connect an authentication backend to sign in.";
    });
  }

  if (elementExists(signInForm)) {
    handleAccountSubmit(signInForm, false);
  }

  if (elementExists(createAccountForm)) {
    handleAccountSubmit(createAccountForm, true);
  }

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
          "Thank you for your interest in AUREA BY BSL!";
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

  renderProducts();
  renderGallery();
  renderCart();

  if (new URLSearchParams(window.location.search).get("cart") === "1") {
    openCart();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${window.location.hash}`
    );
  }

});