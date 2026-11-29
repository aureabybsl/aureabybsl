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
  const checkoutCountry = document.getElementById("checkoutCountry");
  const checkoutRegion = document.getElementById("checkoutRegion");
  const deliveryCountries = document.getElementById("deliveryCountries");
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
  const confirmationPaymentStatus = document.getElementById("confirmationPaymentStatus");
  const confirmationTotalLabel = document.getElementById("confirmationTotalLabel");
  const confirmationShippingFee = document.getElementById("confirmationShippingFee");
  const confirmationShippingNote = document.getElementById("confirmationShippingNote");
  const verifyPaymentButton = document.getElementById("verifyPaymentButton");
  const verificationMessage = document.getElementById("verificationMessage");

  let cart = [];
  let settings = shop.getSettings();
  let customerProfile = null;
  let submitting = false;
  let confirmingOrderNumber = "";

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

  function isNigeria(value) {
    return ["nigeria", "federal republic of nigeria"].includes(
      String(value || "").trim().toLowerCase()
    );
  }

  function classifyDelivery(subtotal) {
    const country = checkoutCountry.value.trim();
    if (!country) return { zone: null, supported: false, error: "Enter a destination country." };

    if (isNigeria(country)) {
      const region = checkoutRegion.value.trim().toLowerCase();
      const isDelta = ["delta", "delta state"].includes(region);
      const fee = isDelta ? settings.deltaDeliveryFee : settings.otherNigeriaDeliveryFee;
      if (region.length < 2) {
        return { zone: isDelta ? "delta_nigeria" : "other_nigeria", supported: false, error: "Enter a Nigerian state or province." };
      }
      if (fee === null || !Number.isFinite(Number(fee))) {
        return {
          zone: isDelta ? "delta_nigeria" : "other_nigeria",
          supported: false,
          error: `Delivery fee not configured for ${isDelta ? "Delta State" : "other Nigerian states"}.`
        };
      }
      const freeDomestic = settings.domesticFreeDeliveryEnabled &&
        settings.domesticFreeDeliveryMinimum !== null &&
        Number.isFinite(Number(settings.domesticFreeDeliveryMinimum)) &&
        subtotal >= Number(settings.domesticFreeDeliveryMinimum);
      return {
        zone: isDelta ? "delta_nigeria" : "other_nigeria",
        supported: true,
        fee: freeDomestic ? 0 : Number(fee),
        freeDomestic,
        country
      };
    }

    const allowedCountries = Array.isArray(settings.internationalShippingCountries)
      ? settings.internationalShippingCountries
      : [];
    const countryAllowed = allowedCountries.some(
      name => String(name).trim().toLowerCase() === country.toLowerCase()
    );
    if (!settings.internationalShippingEnabled || !countryAllowed) {
      return {
        zone: "international",
        supported: false,
        error: "International delivery is not currently available to this destination."
      };
    }
    return { zone: "international", supported: true, fee: null, country };
  }

  function updateCountrySuggestions() {
    const countries = Array.isArray(settings.internationalShippingCountries)
      ? settings.internationalShippingCountries
      : [];
    deliveryCountries.replaceChildren(new Option("Nigeria", "Nigeria"));
    countries.forEach(country => {
      if (String(country).trim().toLowerCase() === "nigeria") return;
      deliveryCountries.append(new Option(String(country), String(country)));
    });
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
    const delivery = classifyDelivery(subtotal);
    checkoutSubtotal.textContent = shop.formatPrice(subtotal);
    const method = checkoutForm.elements.deliveryMethod;
    if (delivery.zone === "international") {
      method.value = "International shipping";
      method.disabled = true;
    } else if (method.value === "International shipping" || !method.value) {
      method.value = "Standard delivery";
      method.disabled = false;
    } else {
      method.disabled = false;
    }

    if (!delivery.supported) {
      checkoutDeliveryFee.textContent = delivery.error?.startsWith("Delivery fee not configured")
        ? "Not configured"
        : "Unavailable";
      checkoutTotal.textContent = "—";
      checkoutDeliveryNote.textContent = delivery.error || "";
    } else if (delivery.zone === "international") {
      checkoutDeliveryFee.textContent = "To be confirmed";
      checkoutTotal.textContent = shop.formatPrice(subtotal);
      checkoutDeliveryNote.textContent =
        "Your product payment does not include international delivery. We will calculate the shipping fee based on your destination country and send you a separate shipping quote with payment instructions through your AUREA BY BSL account and email. The checkout total is for products only; international shipping will be charged separately.";
    } else {
      checkoutDeliveryFee.textContent = delivery.freeDomestic
        ? "Free delivery"
        : shop.formatPrice(delivery.fee);
      checkoutTotal.textContent = shop.formatPrice(subtotal + delivery.fee);
      checkoutDeliveryNote.textContent = delivery.freeDomestic
        ? `${settings.deliveryAvailabilityMessage} Your order qualifies for configured domestic free delivery.`
        : `${settings.deliveryAvailabilityMessage} Estimated delivery: ${settings.estimatedDeliveryTime}.`;
    }

    const invalidAddress = !delivery.supported;
    submitButton.disabled = settings.storeStatus === "Closed" || invalidSize || invalidAddress;
    if (!invalidSize && delivery.error) checkoutError.textContent = delivery.error;
  }

  function showConfirmation(order, cartClearWarning = "") {
    confirmingOrderNumber = order.orderNumber;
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
    const international = order.deliveryZone === "international";
    confirmationTotalLabel.textContent = international
      ? "Product payment (shipping charged separately)"
      : "Order total (delivery included)";
    confirmationTotal.textContent = shop.formatOrderPrice(
      order,
      order.productPaymentAmount ?? order.total
    );
    confirmationShippingFee.textContent = international
      ? `Shipping fee: ${order.shippingFee === null
        ? "To be confirmed"
        : `${order.shippingFee} ${order.shippingFeeCurrency}`}`
      : `Shipping fee: ${order.deliveryFee === 0
        ? "Free delivery"
        : shop.formatOrderPrice(order, order.deliveryFee)}`;
    confirmationShippingNote.textContent = international
      ? paymentStatusFor(order) === "PAID"
        ? "Order received. Your international shipping fee is pending confirmation."
        : "Your product payment does not include international delivery. A separate shipping quote will follow after product payment is confirmed."
      : "";
    const paymentStatus = String(order.paymentStatus || "PENDING").toUpperCase();
    confirmationPaymentStatus.textContent = paymentStatus;
    verifyPaymentButton.hidden = paymentStatus !== "PENDING";
    checkoutForm.hidden = true;
    checkoutEmpty.hidden = true;
    checkoutAuthRequired.hidden = true;
    confirmation.hidden = false;
    checkoutMessage.textContent = cartClearWarning
      ? `Your order is saved, but your cart could not be cleared: ${cartClearWarning}`
      : international && paymentStatus === "PAID"
        ? `Order received. Your international shipping fee is pending confirmation.`
        : `Order ${order.orderNumber} payment status: ${paymentStatus}.`;
    document.title = `Order ${order.orderNumber} | ${settings.companyName}`;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function paymentStatusFor(order) {
    return String(order.paymentStatus || "PENDING").toUpperCase();
  }

  function getCheckoutIdempotencyKey() {
    const storageKey = "aureaCheckoutIdempotencyKey";
    let key = window.sessionStorage.getItem(storageKey);
    if (!key) {
      if (!window.crypto?.randomUUID) {
        throw new Error("Secure checkout is unavailable in this browser. Please use an up-to-date browser.");
      }
      key = window.crypto.randomUUID();
      window.sessionStorage.setItem(storageKey, key);
    }
    return key;
  }

  verifyPaymentButton.addEventListener("click", async () => {
    if (!confirmingOrderNumber || verifyPaymentButton.disabled) return;
    verifyPaymentButton.disabled = true;
    verificationMessage.textContent = "Checking the payment status securely…";
    try {
      await shop.verifyMonnifyPayment(confirmingOrderNumber);
      const orders = await shop.loadOrders();
      const order = orders.find(item => item.orderNumber === confirmingOrderNumber);
      if (!order) throw new Error("The verified order could not be loaded from your account.");
      showConfirmation(order);
      verificationMessage.textContent = `Payment status confirmed by the secure backend: ${order.paymentStatus}.`;
    } catch (error) {
      verificationMessage.textContent = error.message;
    } finally {
      verifyPaymentButton.disabled = false;
    }
  });

  [checkoutCountry, checkoutRegion].forEach(field => {
    field.addEventListener("input", () => {
      checkoutError.textContent = "";
      renderCart();
    });
  });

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
      const delivery = classifyDelivery(cart.reduce((sum, item) => {
        const product = shop.getProduct(item.id);
        return product ? sum + product.price * item.quantity : sum;
      }, 0));
      if (!delivery.supported) {
        throw new Error(delivery.error || "Delivery is not available for this address.");
      }
      const details = {
        name: String(formData.get("name")).trim(),
        email: String(formData.get("email")).trim(),
        phone: String(formData.get("phone")).trim(),
        address: String(formData.get("address")).trim(),
        city: String(formData.get("city")).trim(),
        region: String(formData.get("region")).trim(),
        postalCode: String(formData.get("postalCode")).trim(),
        country: String(formData.get("country")).trim(),
        deliveryMethod: delivery.zone === "international"
          ? "International shipping"
          : String(formData.get("deliveryMethod")),
        items: cart
      };
      const payment = await shop.createMonnifyPayment(
        details,
        getCheckoutIdempotencyKey(),
        window.location.href
      );
      const checkoutUrl = new URL(payment.checkoutUrl);
      if (
        checkoutUrl.protocol !== "https:" ||
        !checkoutUrl.hostname.endsWith(".monnify.com")
      ) {
        throw new Error("The payment provider returned an invalid checkout address.");
      }
      try {
        cart = await shop.saveCart([]);
        updateCartCount();
      } catch (error) {
        console.error("The order was started, but the cart could not be cleared.", error);
      }
      window.sessionStorage.removeItem("aureaCheckoutIdempotencyKey");
      window.location.assign(checkoutUrl.toString());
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
        const delivery = classifyDelivery(cart.reduce((sum, item) => {
          const product = shop.getProduct(item.id);
          return product ? sum + product.price * item.quantity : sum;
        }, 0));
        checkoutForm.querySelector('[type="submit"]').disabled =
            settings.storeStatus === "Closed" || invalidSize || !delivery.supported;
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
      updateCountrySuggestions();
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
        let previousOrders = await shop.loadOrders();
        let order = previousOrders.find(item => item.orderNumber === requestedOrder);
        if (order) {
          if (new URLSearchParams(window.location.search).get("payment") === "return") {
            try {
              await shop.verifyMonnifyPayment(requestedOrder);
              previousOrders = await shop.loadOrders();
              const verifiedOrder = previousOrders.find(item => item.orderNumber === requestedOrder);
              if (!verifiedOrder) {
                throw new Error("The verified order could not be loaded from your account.");
              }
              order = verifiedOrder;
              verificationMessage.textContent = `Payment status confirmed by the secure backend: ${order.paymentStatus}.`;
            } catch (error) {
              verificationMessage.textContent =
                `We could not verify the payment yet. ${error.message}`;
            }
          }
          showConfirmation(order);
        } else {
          checkoutMessage.textContent = "That order reference is not available in your account.";
        }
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
