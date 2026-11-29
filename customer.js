document.addEventListener("DOMContentLoaded", () => {
  const shop = window.AureaShop;

  if (!shop) {
    throw new Error("The shared AUREA shop data script did not load.");
  }

  const sidebar = document.getElementById("customerSidebar");
  const customerLayout = document.getElementById("customerLayout");
  const authRequired = document.getElementById("customerAuthRequired");
  const authMessage = document.getElementById("customerAuthMessage");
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
  const customerReference = document.getElementById("customerReference");
  const customerOverviewReference = document.getElementById("customerOverviewReference");
  const customerUnreadBadge = document.getElementById("customerUnreadBadge");
  const customerNotificationBadge = document.getElementById("customerNotificationBadge");
  const customerNotificationsList = document.getElementById("customerNotificationsList");
  const customerNotificationFeedback = document.getElementById("customerNotificationFeedback");
  const conversationList = document.getElementById("customerConversationList");
  const messageList = document.getElementById("customerMessageList");
  const chatHeading = document.getElementById("customerChatHeading");
  const newConversationForm = document.getElementById("customerNewConversationForm");
  const replyForm = document.getElementById("customerReplyForm");
  const messagingFeedback = document.getElementById("customerMessagingFeedback");
  const mobileViewport = window.matchMedia("(max-width: 760px)");

  if (!sidebar || !menuToggle || !sidebarOverlay) return;

  let orders = [];
  let lastOrderTrigger = null;
  let redirecting = false;
  let roleCheckVersion = 0;
  let messagingProfile = null;
  let conversations = [];
  let messageRows = [];
  let selectedConversationId = null;
  let messagingCleanup = null;
  let messagingPoll = null;
  let messagingRefreshActive = false;
  let customerNotifications = [];

  function navigateOnce(url) {
    if (redirecting) return;
    redirecting = true;
    window.location.replace(url);
  }

  function showBackendNotice(message) {
    if (feedback) feedback.textContent = message;
    if (authMessage && !authRequired.hidden) authMessage.textContent = message;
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
    if (pageName === "messages") refreshMessaging(Boolean(selectedConversationId));
    if (pageName === "notifications") loadCustomerNotifications();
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

  function renderCustomerNotifications() {
    const unreadCount = customerNotifications.filter(notification => !notification.is_read).length;
    if (customerNotificationBadge) {
      customerNotificationBadge.textContent = unreadCount > 99 ? "99+" : String(unreadCount);
      customerNotificationBadge.hidden = unreadCount === 0;
    }
    if (!customerNotificationsList) return;
    if (!customerNotifications.length) {
      const empty = document.createElement("p");
      empty.className = "customer-empty-state";
      empty.textContent = "You have no notifications yet.";
      customerNotificationsList.replaceChildren(empty);
      return;
    }
    customerNotificationsList.replaceChildren(...customerNotifications.map(notification => {
      const item = document.createElement("article");
      item.className = "customer-notification";
      item.classList.toggle("unread", !notification.is_read);
      const heading = document.createElement("strong");
      heading.textContent = notification.title;
      const body = document.createElement("p");
      body.textContent = notification.body;
      const time = document.createElement("time");
      time.dateTime = notification.created_at;
      time.textContent = customerMessageDate(notification.created_at);
      item.append(heading, body, time);
      if (notification.order_id) {
        const order = orders.find(entry => entry.id === notification.order_id);
        if (order) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "customer-order-details-link";
          button.textContent = `View order ${order.orderNumber}`;
          button.addEventListener("click", () => {
            const trigger = [...(allOrders?.querySelectorAll("[data-order-number]") || [])]
              .find(entry => entry.dataset.orderNumber === order.orderNumber);
            openOrderDetails(order, trigger);
          });
          item.append(button);
        }
      }
      return item;
    }));
  }

  async function loadCustomerNotifications() {
    try {
      customerNotifications = await shop.loadCustomerNotifications();
      renderCustomerNotifications();
      if (customerNotificationFeedback) customerNotificationFeedback.textContent = "";
    } catch (error) {
      if (customerNotificationFeedback) customerNotificationFeedback.textContent = error.message;
    }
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

  function customerMessageDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "Time unavailable";
    const settings = shop.getSettings();
    return new Intl.DateTimeFormat(settings.language || "en", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: settings.timezone || "Africa/Lagos"
    }).format(date);
  }

  function unreadMessages(conversation, senderRole) {
    const readAt = new Date(conversation.customer_read_at).getTime();
    return messageRows.filter(message => (
      message.conversation_id === conversation.id &&
      message.sender_role === senderRole &&
      new Date(message.created_at).getTime() > readAt
    )).length;
  }

  function conversationStatus(conversation) {
    return conversation.last_sender_role === "admin"
      ? "Awaiting your reply"
      : "Awaiting admin reply";
  }

  function updateCustomerUnreadBadge() {
    const count = conversations.reduce(
      (total, conversation) => total + unreadMessages(conversation, "admin"),
      0
    );
    if (!customerUnreadBadge) return;
    customerUnreadBadge.textContent = count > 99 ? "99+" : String(count);
    customerUnreadBadge.hidden = count === 0;
  }

  function renderConversationList() {
    if (!conversationList) return;
    if (!conversations.length) {
      const empty = document.createElement("p");
      empty.className = "customer-empty-state";
      empty.textContent = "No conversations yet. Send AUREA BY BSL a message to get started.";
      conversationList.replaceChildren(empty);
      return;
    }

    conversationList.replaceChildren(...conversations.map(conversation => {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "customer-conversation-item";
      item.classList.toggle("selected", conversation.id === selectedConversationId);
      item.setAttribute("aria-pressed", String(conversation.id === selectedConversationId));

      const top = document.createElement("span");
      top.className = "customer-conversation-item-top";
      const subject = document.createElement("strong");
      subject.textContent = conversation.subject;
      const unread = unreadMessages(conversation, "admin");
      top.append(subject);
      if (unread) {
        const badge = document.createElement("span");
        badge.className = "customer-inline-unread";
        badge.textContent = unread > 99 ? "99+" : String(unread);
        top.append(badge);
      }

      const status = document.createElement("span");
      status.className = "customer-conversation-status";
      status.textContent = conversationStatus(conversation);
      const date = document.createElement("small");
      date.textContent = customerMessageDate(conversation.last_message_at);
      item.append(top, status, date);
      item.addEventListener("click", () => selectConversation(conversation.id));
      return item;
    }));
  }

  function renderSelectedConversation() {
    const conversation = conversations.find(item => item.id === selectedConversationId);
    if (!conversation) {
      chatHeading.replaceChildren();
      const title = document.createElement("h2");
      title.textContent = "Select a conversation";
      const detail = document.createElement("p");
      detail.textContent = "Messages from AUREA BY BSL will appear here.";
      chatHeading.append(title, detail);
      const empty = document.createElement("p");
      empty.className = "customer-empty-state";
      empty.textContent = "Select a conversation or start a new message.";
      messageList.replaceChildren(empty);
      replyForm.elements.message.disabled = true;
      replyForm.querySelector("button[type='submit']").disabled = true;
      return;
    }

    chatHeading.replaceChildren();
    const title = document.createElement("h2");
    title.textContent = conversation.subject;
    const detail = document.createElement("p");
    detail.textContent = `${conversationStatus(conversation)}${conversation.orders?.order_number ? ` · Order ${conversation.orders.order_number}` : ""}`;
    chatHeading.append(title, detail);

    const rows = messageRows.filter(message => message.conversation_id === conversation.id);
    if (!rows.length) {
      const empty = document.createElement("p");
      empty.className = "customer-empty-state";
      empty.textContent = "No messages in this conversation yet.";
      messageList.replaceChildren(empty);
    } else {
      messageList.replaceChildren(...rows.map(message => {
        const item = document.createElement("article");
        item.className = `customer-message ${message.sender_role === "customer" ? "from-customer" : "from-admin"}`;
        const sender = document.createElement("strong");
        sender.textContent = message.sender_role === "customer" ? "You" : "AUREA BY BSL";
        const body = document.createElement("p");
        body.textContent = message.body;
        const timestamp = document.createElement("time");
        timestamp.dateTime = message.created_at;
        timestamp.textContent = customerMessageDate(message.created_at);
        item.append(sender, body, timestamp);
        return item;
      }));
      messageList.scrollTop = messageList.scrollHeight;
    }
    replyForm.elements.message.disabled = Boolean(conversation.archived);
    replyForm.querySelector("button[type='submit']").disabled = Boolean(conversation.archived);
  }

  function renderMessaging() {
    renderConversationList();
    renderSelectedConversation();
    updateCustomerUnreadBadge();
  }

  async function refreshMessaging(markSelectedRead = false) {
    if (!messagingProfile || messagingRefreshActive) return;
    messagingRefreshActive = true;
    try {
      let data = await shop.loadMessagingData(false);
      conversations = data.conversations;
      messageRows = data.messages;
      if (markSelectedRead && selectedConversationId) {
        await shop.markConversationRead(selectedConversationId);
        data = await shop.loadMessagingData(false);
        conversations = data.conversations;
        messageRows = data.messages;
      }
      renderMessaging();
      if (messagingFeedback) messagingFeedback.textContent = "";
    } catch (error) {
      if (messagingFeedback) messagingFeedback.textContent = error.message;
    } finally {
      messagingRefreshActive = false;
    }
  }

  async function selectConversation(conversationId) {
    selectedConversationId = conversationId;
    renderMessaging();
    try {
      await shop.markConversationRead(conversationId);
      await refreshMessaging();
    } catch (error) {
      if (messagingFeedback) messagingFeedback.textContent = error.message;
    }
  }

  async function beginCustomerMessaging(profile) {
    messagingProfile = profile;
    const reference = profile.customer_reference || "Unavailable";
    customerReference.textContent = reference;
    customerOverviewReference.textContent = reference;
    const loading = document.createElement("p");
    loading.className = "customer-empty-state";
    loading.textContent = "Loading your conversations…";
    conversationList.replaceChildren(loading);
    const orderSelect = newConversationForm.elements.orderId;
    orderSelect.replaceChildren(new Option("Not related to an order", ""));
    orders.forEach(order => {
      orderSelect.add(new Option(order.orderNumber, order.id));
    });

    await refreshMessaging();
    messagingCleanup?.();
    messagingCleanup = shop.subscribeToMessaging(profile, false, () => {
      window.setTimeout(() => refreshMessaging(Boolean(selectedConversationId)), 250);
    });
    if (messagingPoll) window.clearInterval(messagingPoll);
    messagingPoll = window.setInterval(
      () => refreshMessaging(Boolean(selectedConversationId)),
      15000
    );
  }

  function formatOrderDate(value) {
    const date = new Date(value);
    const settings = shop.getSettings();

    return Number.isNaN(date.getTime())
      ? "Date unavailable"
      : new Intl.DateTimeFormat(settings.language || "en", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: settings.timezone || "Africa/Lagos"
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
        makeCell(shop.formatOrderPrice(order, Number(order.total) || 0)),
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
        makeCell(shop.formatOrderPrice(order, Number(order.total) || 0)),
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
    appendDetail(details, "Transaction reference", order.transactionReference || "Not available");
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

    if (order.paymentStatus === "PENDING" && order.transactionReference) {
      const verifyButton = document.createElement("button");
      verifyButton.type = "button";
      verifyButton.className = "customer-order-details-link";
      verifyButton.textContent = "Check payment status";
      verifyButton.addEventListener("click", async () => {
        verifyButton.disabled = true;
        try {
          await shop.verifyMonnifyPayment(order.orderNumber);
          await shop.loadOrders();
          const updatedOrder = shop.getOrders().find(
            item => item.orderNumber === order.orderNumber
          );
          if (!updatedOrder) throw new Error("The updated order could not be loaded.");
          renderOrders();
          openOrderDetails(
            updatedOrder,
            [...(allOrders?.querySelectorAll("[data-order-number]") || [])].find(
              button => button.dataset.orderNumber === order.orderNumber
            )
          );
          showBackendNotice(`Payment status confirmed by the secure backend: ${updatedOrder.paymentStatus}.`);
        } catch (error) {
          showBackendNotice(error.message);
          verifyButton.disabled = false;
        }
      });
      details.append(verifyButton);
    }

    const itemsHeading = document.createElement("h3");
    itemsHeading.textContent = "Items";
    const list = document.createElement("ul");

    (Array.isArray(order.items) ? order.items : []).forEach(item => {
      const listItem = document.createElement("li");
      const subtotal = Number(item.subtotal) || 0;
      listItem.textContent =
        `${item.name} · Size ${item.size} · Qty ${item.quantity} · ${shop.formatOrderPrice(order, subtotal)}`;
      list.append(listItem);
    });

    const total = document.createElement("p");
    total.className = "customer-order-detail-total";
    const international = order.deliveryZone === "international";
    total.textContent = international
      ? `Product payment (shipping charged separately): ${shop.formatOrderPrice(order, order.productPaymentAmount)}`
      : `Order total (delivery included): ${shop.formatOrderPrice(order, Number(order.total) || 0)}`;

    orderDetailContent.append(heading, details, itemsHeading, list, total);
    if (international) {
      const shipping = document.createElement("section");
      shipping.className = "customer-shipping-details";
      const shippingHeading = document.createElement("h3");
      shippingHeading.textContent = "International shipping";
      const shippingStatus = document.createElement("p");
      shippingStatus.textContent = `Status: ${order.shippingStatus.replaceAll("_", " ")}`;
      const fee = document.createElement("p");
      fee.textContent = order.shippingFee === null
        ? "Shipping fee: To be confirmed"
        : `Shipping fee: ${order.shippingFee} ${order.shippingFeeCurrency}`;
      shipping.append(shippingHeading, shippingStatus, fee);
      if (order.shippingQuoteMessage) {
        appendDetail(shipping, "Quote details", order.shippingQuoteMessage);
      }
      if (order.shippingPaymentInstructions) {
        appendDetail(shipping, "Payment instructions", order.shippingPaymentInstructions);
      }
      if (order.shippingPaymentStatus === "PAID") {
        const paymentStatus = document.createElement("p");
        paymentStatus.textContent = "Separate shipping payment: PAID";
        shipping.append(paymentStatus);
      } else if (order.shippingStatus === "QUOTE_SENT" && order.shippingPaymentStatus !== "PAID") {
        if (order.shippingTransactionReference) {
          const verifyShippingButton = document.createElement("button");
          verifyShippingButton.type = "button";
          verifyShippingButton.className = "customer-order-details-link";
          verifyShippingButton.textContent = "Check shipping payment status";
          verifyShippingButton.addEventListener("click", async () => {
            verifyShippingButton.disabled = true;
            try {
              await shop.verifyInternationalShippingPayment(order.orderNumber);
              await shop.loadOrders();
              const updatedOrder = shop.getOrders().find(
                item => item.orderNumber === order.orderNumber
              );
              if (!updatedOrder) throw new Error("The updated order could not be loaded.");
              renderOrders();
              openOrderDetails(
                updatedOrder,
                [...(allOrders?.querySelectorAll("[data-order-number]") || [])].find(
                  button => button.dataset.orderNumber === order.orderNumber
                )
              );
              await loadCustomerNotifications();
            } catch (error) {
              showBackendNotice(error.message);
              verifyShippingButton.disabled = false;
            }
          });
          shipping.append(verifyShippingButton);
        }
        const payButton = document.createElement("button");
        payButton.type = "button";
        payButton.className = "customer-primary-button";
        payButton.textContent = "Pay shipping quote separately";
        payButton.addEventListener("click", async () => {
          payButton.disabled = true;
          payButton.textContent = "Preparing secure payment…";
          try {
            const returnUrl = new URL("customer.html", window.location.href);
            returnUrl.searchParams.set("shipping", "return");
            returnUrl.searchParams.set("order", order.orderNumber);
            const payment = await shop.createInternationalShippingPayment(
              order.orderNumber,
              returnUrl.toString()
            );
            const checkoutUrl = new URL(payment.checkoutUrl);
            if (
              checkoutUrl.protocol !== "https:" ||
              !checkoutUrl.hostname.endsWith(".monnify.com")
            ) {
              throw new Error("The payment provider returned an invalid checkout address.");
            }
            window.location.assign(checkoutUrl.toString());
          } catch (error) {
            showBackendNotice(error.message);
            payButton.disabled = false;
            payButton.textContent = "Pay shipping quote separately";
          }
        });
        shipping.append(payButton);
      }
      orderDetailContent.append(shipping);
    }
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

  document.querySelectorAll("[data-copy-customer-reference]").forEach(button => {
    button.addEventListener("click", async () => {
      const reference = customerOverviewReference?.textContent ||
        customerReference?.textContent || "";
      try {
        await navigator.clipboard.writeText(reference);
        showBackendNotice("Customer reference copied.");
      } catch {
        showBackendNotice("Your browser could not copy the reference. Select and copy it manually.");
      }
    });
  });

  document.getElementById("copyCustomerReference")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(customerReference.textContent);
      if (messagingFeedback) messagingFeedback.textContent = "Customer reference copied.";
    } catch {
      if (messagingFeedback) messagingFeedback.textContent =
        "Your browser could not copy the reference. Select and copy it manually.";
    }
  });

  document.getElementById("markNotificationsRead")?.addEventListener("click", async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await shop.markCustomerNotificationsRead();
      await loadCustomerNotifications();
      if (customerNotificationFeedback) customerNotificationFeedback.textContent = "Notifications marked as read.";
    } catch (error) {
      if (customerNotificationFeedback) customerNotificationFeedback.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });

  document.getElementById("startCustomerConversation")?.addEventListener("click", () => {
    newConversationForm.hidden = !newConversationForm.hidden;
    if (!newConversationForm.hidden) newConversationForm.elements.subject.focus();
  });

  newConversationForm?.addEventListener("submit", async event => {
    event.preventDefault();
    if (!newConversationForm.reportValidity()) return;
    const submit = newConversationForm.querySelector("[type='submit']");
    submit.disabled = true;
    try {
      const conversationId = await shop.startConversation(
        newConversationForm.elements.subject.value,
        newConversationForm.elements.message.value,
        newConversationForm.elements.orderId.value
      );
      newConversationForm.reset();
      newConversationForm.hidden = true;
      selectedConversationId = conversationId;
      if (messagingFeedback) messagingFeedback.textContent = "Your message was sent to AUREA BY BSL.";
      await refreshMessaging(true);
    } catch (error) {
      if (messagingFeedback) messagingFeedback.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  });

  replyForm?.addEventListener("submit", async event => {
    event.preventDefault();
    const message = replyForm.elements.message.value.trim();
    if (!selectedConversationId || !message) return;
    const submit = replyForm.querySelector("[type='submit']");
    submit.disabled = true;
    try {
      await shop.sendConversationMessage(selectedConversationId, message);
      replyForm.reset();
      if (messagingFeedback) messagingFeedback.textContent = "Your reply was sent.";
      await refreshMessaging(true);
    } catch (error) {
      if (messagingFeedback) messagingFeedback.textContent = error.message;
    } finally {
      renderSelectedConversation();
    }
  });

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

  window.addEventListener("aurea-storage-updated", event => {
    if (event.detail?.key === "aureaCart") updateCartCount();
    if (event.detail?.key === "aureaOrders") renderOrders();
    if (event.detail?.key === shop.settingsKey) {
      shop.applySettings();
      renderOrders();
    }
  });

  document
    .getElementById("customerProfileForm")
    ?.addEventListener("submit", async event => {
      event.preventDefault();
      const form = event.currentTarget;
      if (!form.reportValidity()) return;
      const firstName = form.elements.firstName.value.trim();
      const lastName = form.elements.lastName.value.trim();
      try {
        const profile = await shop.updateProfile({
          fullName: `${firstName} ${lastName}`.trim(),
          phone: form.elements.phone.value.trim(),
          address: form.elements.address.value.trim()
        });
        const displayName = profile.full_name || "Customer";
        document.getElementById("customerName").textContent = `Welcome, ${displayName}`;
        document.getElementById("customerAvatar").textContent =
          displayName.charAt(0).toUpperCase();
        showBackendNotice("Profile saved to Supabase.");
      } catch (error) {
        showBackendNotice(error.message);
      }
    });

  document
    .getElementById("customerPasswordForm")
    ?.addEventListener("submit", async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const currentPassword = form.elements.currentPassword.value;
      const newPassword = form.elements.newPassword.value;
      const confirmPassword = form.elements.confirmPassword.value;
      if (newPassword.length < 8) {
        showBackendNotice("Your new password must be at least 8 characters.");
        return;
      }
      if (newPassword !== confirmPassword) {
        showBackendNotice("The new password and confirmation do not match.");
        return;
      }
      try {
        const user = await shop.getCurrentUser();
        await shop.reauthenticate(user.email, currentPassword);
        await shop.updatePassword(newPassword);
        form.reset();
        showBackendNotice("Password updated successfully.");
      } catch (error) {
        showBackendNotice(error.message);
      }
    });

  document.getElementById("customerLogout")?.addEventListener("click", async () => {
    try {
      await shop.signOut();
      navigateOnce("index.html?auth=1");
    } catch (error) {
      showBackendNotice(error.message);
    }
  });

  if (shop.isBackendConfigured()) {
    try {
      shop.onAuthStateChange((event, session) => {
        if (event === "SIGNED_OUT") {
          navigateOnce("index.html?auth=1");
          return;
        }
        if (!session || !["INITIAL_SESSION", "SIGNED_IN", "TOKEN_REFRESHED", "USER_UPDATED"].includes(event)) {
          return;
        }
        const version = ++roleCheckVersion;
        shop.getCurrentProfile().then(profile => {
          if (version !== roleCheckVersion || redirecting) return;
          if (profile?.role === "admin") {
            navigateOnce("admin.html");
          } else if (profile?.role !== "customer") {
            customerLayout.hidden = true;
            authRequired.hidden = false;
            showBackendNotice("Access denied: your account role could not be verified.");
          }
        }).catch(error => {
          if (version !== roleCheckVersion || redirecting) return;
          customerLayout.hidden = true;
          authRequired.hidden = false;
          showBackendNotice(`Your account role could not be verified. ${error.message}`);
        });
      });
    } catch (error) {
      console.error("Could not monitor the Supabase session.", error);
    }
  }

  const requestedSection = new URLSearchParams(window.location.search)
    .get("section");
  const sectionName = requestedSection &&
    document.getElementById(`customer-${requestedSection}`)
    ? requestedSection
    : "overview";

  async function initializeCustomerAccount() {
    try {
      if (!shop.isBackendConfigured()) throw new Error(shop.backendError());
      await shop.loadSettings();
      await shop.loadProducts();
      await shop.loadCart();
      const user = await shop.getCurrentUser();
      if (!user) {
        customerLayout.hidden = true;
        authRequired.hidden = false;
        showBackendNotice("Sign in to access your private profile and order history.");
        return;
      }

      const profile = await shop.getCurrentProfile();
      if (profile?.role === "admin") {
        navigateOnce("admin.html");
        return;
      }
      if (profile?.role !== "customer") {
        customerLayout.hidden = true;
        authRequired.hidden = false;
        showBackendNotice("Access denied: your customer account role could not be verified.");
        return;
      }
      const fullName = profile.full_name || "";
      const names = fullName.split(/\s+/);
      const profileForm = document.getElementById("customerProfileForm");
      profileForm.elements.firstName.value = names.shift() || "";
      profileForm.elements.lastName.value = names.join(" ");
      profileForm.elements.email.value = profile.email || user.email || "";
      profileForm.elements.phone.value = profile.phone || "";
      profileForm.elements.address.value = profile.address || "";
      document.getElementById("customerName").textContent =
        `Welcome, ${fullName || "Customer"}`;
      document.getElementById("customerAvatar").textContent =
        (fullName || "A").charAt(0).toUpperCase();
      await shop.loadOrders();
      selectCustomerPage(sectionName);
      shop.applySettings();
      updateCartCount();
      renderOrders();
      await loadCustomerNotifications();
      await beginCustomerMessaging(profile);
      const returnParams = new URLSearchParams(window.location.search);
      if (returnParams.get("shipping") === "return") {
        const orderNumber = returnParams.get("order");
        const order = orders.find(item => item.orderNumber === orderNumber);
        if (order) {
          try {
            await shop.verifyInternationalShippingPayment(orderNumber);
            await shop.loadOrders();
            renderOrders();
            const updatedOrder = shop.getOrders().find(item => item.orderNumber === orderNumber);
            if (updatedOrder) {
              openOrderDetails(
                updatedOrder,
                [...(allOrders?.querySelectorAll("[data-order-number]") || [])].find(
                  button => button.dataset.orderNumber === orderNumber
                )
              );
              showBackendNotice(`Shipping payment status confirmed: ${updatedOrder.shippingPaymentStatus}.`);
            }
            await loadCustomerNotifications();
          } catch (error) {
            showBackendNotice(`The shipping payment could not be verified yet. ${error.message}`);
          }
        } else {
          showBackendNotice("That shipping payment order is not available in your account.");
        }
        returnParams.delete("shipping");
        returnParams.delete("order");
        const remainingQuery = returnParams.toString();
        window.history.replaceState(
          {},
          "",
          `${window.location.pathname}${remainingQuery ? `?${remainingQuery}` : ""}${window.location.hash}`
        );
      }
      window.setInterval(loadCustomerNotifications, 30000);
    } catch (error) {
      customerLayout.hidden = true;
      authRequired.hidden = false;
      showBackendNotice(error.message);
    }
  }

  initializeCustomerAccount();
});
