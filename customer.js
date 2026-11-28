document.addEventListener("DOMContentLoaded", () => {
  const shop = window.AureaShop;

  if (!shop) {
    throw new Error("The shared AUREA shop data script did not load.");
  }

  const sidebar = document.getElementById("customerSidebar");
  const menuToggle = document.getElementById("customerMenuToggle");
  const sidebarOverlay = document.getElementById("customerSidebarOverlay");
  const navigationItems = document.querySelectorAll(".customer-nav-item");
  const pageTriggers = document.querySelectorAll("[data-customer-page]");
  const sections = document.querySelectorAll(".customer-section");
  const feedback = document.getElementById("customerFeedback");
  const cartCount = document.getElementById("customerCartCount");
  const totalOrders = document.getElementById("customerTotalOrders");
  const pendingOrders = document.getElementById("customerPendingOrders");
  const recentOrders = document.getElementById("customerRecentOrders");
  const allOrders = document.getElementById("customerAllOrders");
  const orderModal = document.getElementById("customerOrderModal");
  const orderDetailContent = document.getElementById(
    "customerOrderDetailContent"
  );
  const closeOrderButton = document.getElementById("closeCustomerOrder");
  const mobileViewport = window.matchMedia("(max-width: 760px)");

  if (!sidebar || !menuToggle || !sidebarOverlay) return;

  let orders = [];
  let lastOrderTrigger = null;

  function showBackendNotice(message) {
    if (feedback) feedback.textContent = message;
  }

  function setSidebarOpen(open) {
    const isOpen = open && mobileViewport.matches;

    sidebar.classList.toggle("open", isOpen);
    sidebarOverlay.classList.toggle("visible", isOpen);
    sidebar.setAttribute(
      "aria-hidden",
      String(mobileViewport.matches && !isOpen)
    );
    sidebarOverlay.setAttribute("aria-hidden", String(!isOpen));
    menuToggle.setAttribute("aria-expanded", String(isOpen));
    menuToggle.setAttribute(
      "aria-label",
      isOpen ? "Close account menu" : "Open account menu"
    );
    menuToggle.textContent = isOpen ? "×" : "☰";
    document.body.classList.toggle("customer-menu-open", isOpen);
  }

  function selectCustomerPage(pageName, moveFocus = false) {
    const selectedSection = document.getElementById(
      `customer-${pageName}`
    );

    if (
      !selectedSection ||
      !selectedSection.classList.contains("customer-section")
    ) return;

    sections.forEach(section => {
      const isSelected = section === selectedSection;
      section.classList.toggle("active", isSelected);
      section.setAttribute("aria-hidden", String(!isSelected));
    });

    navigationItems.forEach(item => {
      const isSelected = item.dataset.customerPage === pageName;
      item.classList.toggle("active", isSelected);

      if (isSelected) {
        item.setAttribute("aria-current", "page");
      } else {
        item.removeAttribute("aria-current");
      }
    });

    if (moveFocus) {
      const heading = selectedSection.querySelector("h1");

      if (heading) {
        heading.setAttribute("tabindex", "-1");
        heading.focus({ preventScroll: true });
      }
    }

    if (feedback) feedback.textContent = "";
    setSidebarOpen(false);
  }

  function updateCartCount() {
    if (!cartCount) return;

    try {
      const cart = shop.getCart();
      cartCount.textContent = cart.reduce(
        (count, item) => count + item.quantity,
        0
      );
    } catch (error) {
      showBackendNotice(error.message);
    }
  }

  function makeCell(value) {
    const cell = document.createElement("td");
    cell.textContent = value;
    return cell;
  }

  function makeEmptyRow(tableBody, columnCount, message) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = columnCount;
    cell.className = "customer-empty-state";
    cell.textContent = message;
    row.append(cell);
    tableBody.replaceChildren(row);
  }

  function formatOrderDate(value) {
    const date = new Date(value);

    return Number.isNaN(date.getTime())
      ? "Date unavailable"
      : new Intl.DateTimeFormat("en-NG", {
        dateStyle: "medium",
        timeStyle: "short"
      }).format(date);
  }

  function makeOrderButton(order) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "customer-order-details-link";
    button.dataset.orderNumber = String(order.orderNumber || "");
    button.textContent = order.orderNumber || "View order";
    button.setAttribute("aria-label", `View order ${button.textContent}`);
    return button;
  }

  function renderOrders() {
    if (!recentOrders || !allOrders) return;

    try {
      orders = shop.getOrders();
    } catch (error) {
      showBackendNotice(error.message);
      makeEmptyRow(recentOrders, 4, "Order history is unavailable in this browser.");
      makeEmptyRow(allOrders, 6, "Order history is unavailable in this browser.");
      return;
    }

    if (totalOrders) totalOrders.textContent = orders.length;
    if (pendingOrders) {
      pendingOrders.textContent = orders.filter(order => (
        !/delivered|cancelled/i.test(order.deliveryStatus || "")
      )).length;
    }

    if (orders.length === 0) {
      makeEmptyRow(recentOrders, 4, "Your recent orders will appear here.");
      makeEmptyRow(allOrders, 6, "You haven't placed any orders yet.");
      return;
    }

    const recentRows = orders.slice(0, 3).map(order => {
      const row = document.createElement("tr");
      const orderCell = document.createElement("td");
      orderCell.append(makeOrderButton(order));
      row.append(
        orderCell,
        makeCell(formatOrderDate(order.placedAt)),
        makeCell(shop.formatPrice(Number(order.total) || 0)),
        makeCell(order.deliveryStatus || "Awaiting store confirmation")
      );
      return row;
    });

    const orderRows = orders.map(order => {
      const row = document.createElement("tr");
      const orderCell = document.createElement("td");
      const itemCount = Array.isArray(order.items)
        ? order.items.reduce(
          (count, item) => count + (Number(item.quantity) || 0),
          0
        )
        : 0;

      orderCell.append(makeOrderButton(order));
      row.append(
        orderCell,
        makeCell(formatOrderDate(order.placedAt)),
        makeCell(`${itemCount} item${itemCount === 1 ? "" : "s"}`),
        makeCell(shop.formatPrice(Number(order.total) || 0)),
        makeCell(order.paymentStatus || "Not paid"),
        makeCell(order.deliveryStatus || "Awaiting store confirmation")
      );
      return row;
    });

    recentOrders.replaceChildren(...recentRows);
    allOrders.replaceChildren(...orderRows);
  }

  function appendDetail(parent, label, value) {
    const paragraph = document.createElement("p");
    const strong = document.createElement("strong");
    strong.textContent = `${label}: `;
    paragraph.append(strong, document.createTextNode(value || "Not provided"));
    parent.append(paragraph);
  }

  function openOrderDetails(order, trigger) {
    if (!orderModal || !orderDetailContent) return;

    lastOrderTrigger = trigger;
    orderDetailContent.replaceChildren();

    const heading = document.createElement("h2");
    heading.id = "customerOrderModalTitle";
    heading.textContent = `Order ${order.orderNumber}`;

    const details = document.createElement("div");
    details.className = "customer-order-detail-summary";
    appendDetail(details, "Order date", formatOrderDate(order.placedAt));
    appendDetail(details, "Payment status", order.paymentStatus || "Not paid");
    appendDetail(
      details,
      "Delivery status",
      order.deliveryStatus || "Awaiting store confirmation"
    );
    appendDetail(details, "Delivery method", order.customer?.deliveryMethod);
    appendDetail(details, "Name", order.customer?.name);
    appendDetail(details, "Email", order.customer?.email);
    appendDetail(details, "Phone", order.customer?.phone);
    appendDetail(details, "Address", order.customer?.address);

    const itemsHeading = document.createElement("h3");
    itemsHeading.textContent = "Items";
    const list = document.createElement("ul");

    (Array.isArray(order.items) ? order.items : []).forEach(item => {
      const listItem = document.createElement("li");
      const subtotal = Number(item.subtotal) || 0;
      listItem.textContent =
        `${item.name} · Size ${item.size} · Qty ${item.quantity} · ${shop.formatPrice(subtotal)}`;
      list.append(listItem);
    });

    const total = document.createElement("p");
    total.className = "customer-order-detail-total";
    total.textContent =
      `Items total (delivery quoted separately): ${shop.formatPrice(Number(order.total) || 0)}`;

    orderDetailContent.append(heading, details, itemsHeading, list, total);
    orderModal.classList.add("active");
    orderModal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    closeOrderButton?.focus();
  }

  function closeOrderDetails() {
    if (!orderModal) return;

    orderModal.classList.remove("active");
    orderModal.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    lastOrderTrigger?.focus();
  }

  function handleOrderDetailClick(event) {
    const trigger = event.target.closest(".customer-order-details-link");
    if (!trigger) return;

    const order = orders.find(
      item => item.orderNumber === trigger.dataset.orderNumber
    );

    if (order) openOrderDetails(order, trigger);
  }

  pageTriggers.forEach(trigger => {
    trigger.addEventListener("click", () => {
      selectCustomerPage(trigger.dataset.customerPage, true);
    });
  });

  menuToggle.addEventListener("click", () => {
    setSidebarOpen(!sidebar.classList.contains("open"));
  });

  sidebarOverlay.addEventListener("click", () => {
    setSidebarOpen(false);
    menuToggle.focus();
  });

  recentOrders?.addEventListener("click", handleOrderDetailClick);
  allOrders?.addEventListener("click", handleOrderDetailClick);
  closeOrderButton?.addEventListener("click", closeOrderDetails);

  orderModal?.addEventListener("click", event => {
    if (event.target === orderModal) closeOrderDetails();
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && orderModal?.classList.contains("active")) {
      closeOrderDetails();
      return;
    }

    if (event.key === "Escape" && sidebar.classList.contains("open")) {
      setSidebarOpen(false);
      menuToggle.focus();
    }
  });

  window.addEventListener("resize", () => {
    if (!mobileViewport.matches) setSidebarOpen(false);
  });

  window.addEventListener("storage", event => {
    if (event.key === "aureaCart") updateCartCount();
    if (event.key === "aureaOrders") renderOrders();
  });

  window.addEventListener("aurea-storage-updated", event => {
    if (event.detail?.key === "aureaCart") updateCartCount();
    if (event.detail?.key === "aureaOrders") renderOrders();
  });

  document
    .getElementById("customerProfileForm")
    ?.addEventListener("submit", event => {
      event.preventDefault();
      showBackendNotice(
        "Profile updates are not connected to a backend and have not been saved."
      );
    });

  document
    .getElementById("customerPasswordForm")
    ?.addEventListener("submit", event => {
      event.preventDefault();
      showBackendNotice(
        "Password updates are not connected to a backend and have not been saved."
      );
    });

  document.getElementById("customerLogout")?.addEventListener("click", () => {
    showBackendNotice("Sign-out is not connected to a backend.");
  });

  const requestedSection = new URLSearchParams(window.location.search)
    .get("section");
  const sectionName = requestedSection &&
    document.getElementById(`customer-${requestedSection}`)
    ? requestedSection
    : "overview";

  selectCustomerPage(sectionName);
  updateCartCount();
  renderOrders();
});
