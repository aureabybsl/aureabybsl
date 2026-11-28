document.addEventListener("DOMContentLoaded", () => {
  const shop = window.AureaShop;

  if (!shop) {
    throw new Error("The shared AUREA shop data script did not load.");
  }

  const checkoutForm = document.getElementById("checkoutForm");
  const checkoutContent = document.getElementById("checkoutForm");
  const checkoutEmpty = document.getElementById("checkoutEmpty");
  const checkoutItems = document.getElementById("checkoutItems");
  const checkoutSubtotal = document.getElementById("checkoutSubtotal");
  const checkoutTotal = document.getElementById("checkoutTotal");
  const checkoutError = document.getElementById("checkoutError");
  const checkoutMessage = document.getElementById("checkoutMessage");
  const checkoutCartCount = document.getElementById("checkoutCartCount");
  const confirmation = document.getElementById("orderConfirmation");
  const confirmationOrderNumber = document.getElementById(
    "confirmationOrderNumber"
  );
  const confirmationItems = document.getElementById("confirmationItems");
  const confirmationCustomer = document.getElementById("confirmationCustomer");
  const confirmationAddress = document.getElementById("confirmationAddress");
  const confirmationDeliveryMethod = document.getElementById(
    "confirmationDeliveryMethod"
  );
  const confirmationTotal = document.getElementById("confirmationTotal");

  let cart = [];
  let cartSubtotal = 0;

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "\"": "&quot;",
      "'": "&#39;"
    })[character]);
  }

  function updateCartCount() {
    checkoutCartCount.textContent = cart.reduce(
      (count, item) => count + item.quantity,
      0
    );
  }

  function renderCart() {
    try {
      cart = shop.getCart();
    } catch (error) {
      checkoutContent.hidden = true;
      checkoutEmpty.hidden = false;
      checkoutEmpty.querySelector("h2").textContent = "Cart unavailable";
      checkoutEmpty.querySelector("p").textContent = error.message;
      checkoutError.textContent = "";
      return;
    }

    updateCartCount();
    cartSubtotal = 0;

    cart.forEach(item => {
      const product = shop.getProduct(item.id);
      if (product) cartSubtotal += product.price * item.quantity;
    });

    if (cart.length === 0) {
      checkoutContent.hidden = true;
      checkoutEmpty.hidden = false;
      confirmation.hidden = true;
      return;
    }

    checkoutEmpty.hidden = true;
    checkoutContent.hidden = false;
    checkoutError.textContent = "";

    checkoutItems.innerHTML = cart.map(item => {
      const product = shop.getProduct(item.id);
      if (!product) return "";

      const lineSubtotal = product.price * item.quantity;

      return `
        <article class="checkout-item">
          <img src="${escapeHTML(product.image)}" alt="${escapeHTML(product.name)}">
          <div>
            <h3>${escapeHTML(product.name)}</h3>
            <p>Size: ${escapeHTML(item.size)}</p>
            <p>Price: ${shop.formatPrice(product.price)} · Quantity: ${item.quantity}</p>
            <strong>Subtotal: ${shop.formatPrice(lineSubtotal)}</strong>
          </div>
        </article>
      `;
    }).join("");

    checkoutSubtotal.textContent = shop.formatPrice(cartSubtotal);
    checkoutTotal.textContent = shop.formatPrice(cartSubtotal);
  }

  function showConfirmation(order, cartClearWarning = "") {
    confirmationOrderNumber.textContent = order.orderNumber;
    confirmationItems.innerHTML = order.items.map(item => `
      <div class="checkout-confirmation-item">
        <span>${escapeHTML(item.name)} · Size ${escapeHTML(item.size)} × ${item.quantity}</span>
        <strong>${shop.formatPrice(item.subtotal)}</strong>
      </div>
    `).join("");
    confirmationCustomer.textContent =
      `${order.customer.name} · ${order.customer.email} · ${order.customer.phone}`;
    confirmationAddress.textContent = order.customer.address;
    confirmationDeliveryMethod.textContent =
      `Delivery method: ${order.customer.deliveryMethod}`;
    confirmationTotal.textContent = shop.formatPrice(order.total);

    checkoutForm.hidden = true;
    checkoutEmpty.hidden = true;
    confirmation.hidden = false;
    checkoutMessage.textContent = cartClearWarning
      ? `Order record saved in this browser, but the cart could not be cleared: ${cartClearWarning}`
      : "Order record saved in this browser only. Payment has not been made or verified.";
    document.title = `Order ${order.orderNumber} | AUREA BY BSL`;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  checkoutForm.addEventListener("submit", event => {
    event.preventDefault();
    checkoutError.textContent = "";

    if (!checkoutForm.reportValidity()) return;

    try {
      cart = shop.getCart();
      if (cart.length === 0) {
        renderCart();
        checkoutError.textContent = "Your cart is empty. Add an item before placing an order.";
        return;
      }

      const formData = new FormData(checkoutForm);
      const subtotal = cart.reduce((total, item) => {
        const product = shop.getProduct(item.id);
        if (!product) throw new Error("A cart item is no longer available.");
        return total + product.price * item.quantity;
      }, 0);

      const order = {
        orderNumber: `AUR-${Date.now().toString(36).toUpperCase()}-${Math.floor(
          Math.random() * 0x10000
        ).toString(36).toUpperCase().padStart(3, "0")}`,
        placedAt: new Date().toISOString(),
        customer: {
          name: String(formData.get("name")).trim(),
          email: String(formData.get("email")).trim(),
          phone: String(formData.get("phone")).trim(),
          address: String(formData.get("address")).trim(),
          deliveryMethod: String(formData.get("deliveryMethod"))
        },
        items: cart.map(item => {
          const product = shop.getProduct(item.id);

          if (!product) throw new Error("A cart item is no longer available.");

          return {
            id: product.id,
            name: product.name,
            image: product.image,
            price: product.price,
            size: item.size,
            quantity: item.quantity,
            subtotal: product.price * item.quantity
          };
        }),
        subtotal,
        total: subtotal,
        paymentStatus: "Not paid",
        deliveryStatus: "Awaiting store confirmation"
      };

      const orders = shop.getOrders();
      shop.saveOrders([order, ...orders]);

      let cartClearWarning = "";

      try {
        shop.saveCart([]);
        cart = [];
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
      console.error("Could not place the browser-local order.", error);
      checkoutError.textContent =
        `${error.message} The cart has not been cleared. Try again or return to the cart.`;
    }
  });

  window.addEventListener("storage", event => {
    if (event.key === "aureaCart" && confirmation.hidden) renderCart();
  });

  renderCart();

  const savedOrderNumber = new URLSearchParams(window.location.search)
    .get("order");

  if (savedOrderNumber) {
    try {
      const savedOrder = shop.getOrders().find(
        order => order.orderNumber === savedOrderNumber
      );

      if (savedOrder) {
        showConfirmation(savedOrder);
      } else {
        checkoutMessage.textContent =
          "That order reference is not available in this browser.";
      }
    } catch (error) {
      checkoutMessage.textContent = error.message;
    }
  }
});
