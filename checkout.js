document.addEventListener("DOMContentLoaded", () => {
  const shop = window.AureaShop;
  if (!shop) throw new Error("The shared AUREA shop data script did not load.");

  const checkoutForm = document.getElementById("checkoutForm");
  const checkoutEmpty = document.getElementById("checkoutEmpty");
  const checkoutAuthRequired = document.getElementById("checkoutAuthRequired");
  const checkoutItems = document.getElementById("checkoutItems");
  const checkoutSubtotal = document.getElementById("checkoutSubtotal");
  const checkoutDeliveryFee = document.getElementById("checkoutDeliveryFee");
  const checkoutTotal = document.getElementById("checkoutTotal");
  const checkoutDeliveryNote = document.getElementById("checkoutDeliveryNote");
  const checkoutError = document.getElementById("checkoutError");
  const checkoutMessage = document.getElementById("checkoutMessage");
  const checkoutCartCount = document.getElementById("checkoutCartCount");
  const confirmation = document.getElementById("orderConfirmation");
  const confirmationOrderNumber = document.getElementById("confirmationOrderNumber");
  const confirmationItems = document.getElementById("confirmationItems");
  const confirmationCustomer = document.getElementById("confirmationCustomer");
  const confirmationAddress = document.getElementById("confirmationAddress");
  const confirmationDeliveryMethod = document.getElementById("confirmationDeliveryMethod");
  const confirmationTotal = document.getElementById("confirmationTotal");

  let cart = [];
  let settings = shop.getSettings();
  let customerProfile = null;
  let submitting = false;

  function applyStoreSettings() {
    settings = shop.applySettings();
    const closed = settings.storeStatus === "Closed";
    checkoutForm.querySelector('[type="submit"]').disabled = closed;
    checkoutMessage.textContent = closed
      ? "The store is currently closed and cannot accept orders."
      : settings.deliveryAvailabilityMessage;
    checkoutError.textContent = closed
      ? "Orders cannot be placed while the store is closed."
      : "";
    return settings;
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
    })[character]);
  }

  function updateCartCount() {
    checkoutCartCount.textContent = cart.reduce((count, item) => count + item.quantity, 0);
  }

  function renderCart() {
    applyStoreSettings();
    updateCartCount();

    if (cart.length === 0) {
      checkoutForm.hidden = true;
      checkoutEmpty.hidden = false;
      checkoutAuthRequired.hidden = true;
      confirmation.hidden = true;
      return;
    }

    checkoutEmpty.hidden = true;
    checkoutForm.hidden = false;
    checkoutItems.innerHTML = cart.map(item => {
      const product = shop.getProduct(item.id);
      if (!product) {
        return `
          <article class="checkout-item checkout-item-unavailable">
            <img src="${escapeHTML(shop.productPlaceholder)}" alt="Product image unavailable" data-product-image>
            <div>
              <h3>Unavailable product</h3>
              <p>This item was delisted or removed. Return to your cart to remove it before checkout.</p>
            </div>
          </article>
        `;
      }
      const lineTotal = product.price * item.quantity;
      return `
        <article class="checkout-item">
          <img src="${escapeHTML(product.image || shop.productPlaceholder)}" alt="${escapeHTML(product.name)}" data-product-image>
          <div>
            <h3>${escapeHTML(product.name)}</h3>
            <p>Size: ${escapeHTML(item.size)}</p>
            <p>Price: ${shop.formatPrice(product.price)} · Quantity: ${item.quantity}</p>
            <strong>Subtotal: ${shop.formatPrice(lineTotal)}</strong>
          </div>
        </article>
      `;
    }).join("");
    shop.handleProductImageErrors(checkoutItems);

    const invalidSize = cart.some(item => {
      const product = shop.getProduct(item.id);
      return !product || !product.sizes.includes(item.size);
    });
    const submitButton = checkoutForm.querySelector('[type="submit"]');
    submitButton.disabled = settings.storeStatus === "Closed" || invalidSize;
    if (invalidSize) {
      checkoutError.textContent = "A cart item is unavailable or has an invalid size. Return to your cart to remove unavailable items and update sizes.";
    }

    const subtotal = cart.reduce((sum, item) => {
      const product = shop.getProduct(item.id);
      if (!product) return sum;
      return sum + product.price * item.quantity;
    }, 0);
    const deliveryFee = subtotal >= Number(settings.freeDeliveryMinimum)
      ? 0
      : Number(settings.deliveryFee);

    checkoutSubtotal.textContent = shop.formatPrice(subtotal);
    checkoutDeliveryFee.textContent = deliveryFee === 0 ? "Free" : shop.formatPrice(deliveryFee);
    checkoutTotal.textContent = shop.formatPrice(subtotal + deliveryFee);
    checkoutDeliveryNote.textContent =
      `${settings.deliveryAvailabilityMessage} Estimated delivery: ${settings.estimatedDeliveryTime}. ` +
      (deliveryFee === 0
        ? "Your order qualifies for free delivery."
        : `Free delivery on orders of ${shop.formatPrice(settings.freeDeliveryMinimum)} or more.`);
  }

  function showConfirmation(order, cartClearWarning = "") {
    confirmationOrderNumber.textContent = order.orderNumber;
    confirmationItems.innerHTML = order.items.map(item => `
      <div class="checkout-confirmation-item">
        <span>${escapeHTML(item.name)} · Size ${escapeHTML(item.size)} × ${item.quantity}</span>
        <strong>${shop.formatOrderPrice(order, item.subtotal)}</strong>
      </div>
    `).join("");
    confirmationCustomer.textContent =
      `${order.customer.name} · ${order.customer.email} · ${order.customer.phone}`;
    confirmationAddress.textContent = order.customer.address;
    confirmationDeliveryMethod.textContent = `Delivery method: ${order.customer.deliveryMethod}`;
    confirmationTotal.textContent = shop.formatOrderPrice(order, order.total);
    checkoutForm.hidden = true;
    checkoutEmpty.hidden = true;
    checkoutAuthRequired.hidden = true;
    confirmation.hidden = false;
    checkoutMessage.textContent = cartClearWarning
      ? `Order submitted securely, but your cart could not be cleared: ${cartClearWarning}`
      : "Order submitted securely to Supabase. Payment has not been made or verified.";
    document.title = `Order ${order.orderNumber} | ${settings.companyName}`;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  checkoutForm.addEventListener("submit", async event => {
    event.preventDefault();
    checkoutError.textContent = "";
    if (submitting) return;
    if (!checkoutForm.reportValidity()) return;
    submitting = true;
    checkoutForm.querySelector('[type="submit"]').disabled = true;

    try {
      if (!shop.isBackendConfigured()) throw new Error(shop.backendError());
      if (settings.storeStatus === "Closed") {
        throw new Error("The store is currently closed and cannot accept orders.");
      }
      const status = shop.getBackendStatus();
      if (!status.settingsLoaded || !status.productsLoaded) {
        throw new Error("Store settings and products must load from Supabase before checkout.");
      }
      if (!await shop.getCurrentUser()) {
        checkoutAuthRequired.hidden = false;
        checkoutForm.hidden = true;
        return;
      }
      if (cart.length === 0) throw new Error("Your cart is empty.");

      const formData = new FormData(checkoutForm);
      const details = {
        name: String(formData.get("name")).trim(),
        email: String(formData.get("email")).trim(),
        phone: String(formData.get("phone")).trim(),
        address: String(formData.get("address")).trim(),
        deliveryMethod: String(formData.get("deliveryMethod")),
        items: cart
      };
      const order = await shop.placeOrder(details);
      let cartClearWarning = "";
      try {
        cart = await shop.saveCart([]);
        updateCartCount();
      } catch (error) {
        cartClearWarning = error.message;
      }
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}?order=${encodeURIComponent(order.orderNumber)}`
      );
      showConfirmation(order, cartClearWarning);
    } catch (error) {
      console.error("Could not submit the Supabase order.", error);
      checkoutError.textContent = `${error.message} Your cart has not been cleared.`;
    } finally {
      submitting = false;
      if (confirmation.hidden) {
        const invalidSize = cart.some(item => {
          const product = shop.getProduct(item.id);
          return !product || !product.sizes.includes(item.size);
        });
        checkoutForm.querySelector('[type="submit"]').disabled =
          settings.storeStatus === "Closed" || invalidSize;
      }
    }
  });

  window.addEventListener("aurea-storage-updated", event => {
    if (event.detail?.key === shop.settingsKey && confirmation.hidden) renderCart();
    if (event.detail?.key === "aureaCart" && confirmation.hidden) {
      cart = shop.getCart();
      renderCart();
    }
  });

  if (shop.isBackendConfigured()) {
    try {
      shop.onAuthStateChange(event => {
        if (event !== "SIGNED_OUT" || !confirmation.hidden) return;
        cart = shop.getCart();
        checkoutForm.hidden = true;
        checkoutEmpty.hidden = true;
        checkoutAuthRequired.hidden = false;
        checkoutMessage.textContent = "Your sign-in session ended. Sign in again to continue; your saved cart remains available.";
        updateCartCount();
      });
    } catch (error) {
      console.error("Could not monitor the checkout session.", error);
    }
  }

  async function initializeCheckout() {
    checkoutAuthRequired.hidden = true;
    try {
      if (!shop.isBackendConfigured()) throw new Error(shop.backendError());
      await shop.loadSettings();
      await shop.loadProducts();
      cart = await shop.loadCart();
      const user = await shop.getCurrentUser();
      if (!user) {
        checkoutForm.hidden = true;
        checkoutEmpty.hidden = true;
        checkoutAuthRequired.hidden = false;
        checkoutMessage.textContent = "Sign in to place a secure order. Your cart is preserved.";
        updateCartCount();
        return;
      }
      customerProfile = await shop.getCurrentProfile();
      if (customerProfile) {
        checkoutForm.elements.namedItem("name").value = customerProfile.full_name || "";
        checkoutForm.elements.namedItem("email").value = customerProfile.email || user.email || "";
        checkoutForm.elements.namedItem("phone").value = customerProfile.phone || "";
        checkoutForm.elements.namedItem("address").value = customerProfile.address || "";
      }
      renderCart();

      const requestedOrder = new URLSearchParams(window.location.search).get("order");
      if (requestedOrder) {
        const previousOrders = await shop.loadOrders();
        const order = previousOrders.find(item => item.orderNumber === requestedOrder);
        if (order) showConfirmation(order);
        else checkoutMessage.textContent = "That order reference is not available in your account.";
      }
    } catch (error) {
      console.error("Checkout could not initialize.", error);
      checkoutForm.hidden = true;
      checkoutEmpty.hidden = true;
      checkoutAuthRequired.hidden = true;
      checkoutMessage.textContent = error.message;
    }
  }

  initializeCheckout();
});
