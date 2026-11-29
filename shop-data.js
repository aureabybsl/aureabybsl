(() => {
  const SETTINGS_KEY = "company_settings";
  const PRODUCT_PLACEHOLDER = "assets/products/product-placeholder.svg";
  const PRODUCT_IMAGE_MAX_SIZE = 5 * 1024 * 1024;
  const PRODUCT_IMAGE_EXTENSIONS = Object.freeze({
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp"
  });
  const defaultSettings = Object.freeze({
    companyName: "AUREA BY BSL",
    businessDescription: "African heritage. Modern elegance.",
    companyLogo: "assets/aurea-logo.png",
    headerImage: "assets/story/african-chic.jpeg",
    businessEmail: "",
    businessPhone: "",
    businessAddress: "",
    whatsappNumber: "",
    currency: "NGN",
    currencySymbol: "₦",
    timezone: "Africa/Lagos",
    language: "en",
    storeStatus: "Open",
    announcementMessage: "African-inspired ready-to-wear ✨",
    announcementEnabled: true,
    deliveryFee: 2500,
    freeDeliveryMinimum: 100000,
    estimatedDeliveryTime: "3–5 business days",
    deliveryAvailabilityMessage: "Delivery is available across Nigeria.",
    instagramUrl: "",
    facebookUrl: "",
    tiktokUrl: "",
    xUrl: "",
    primaryColor: "#e8c84c",
    secondaryColor: "#f7df75",
    buttonColor: "#e8c84c"
  });

  const products = [
    {
      id: 1,
      name: "Adire Statement Dress",
      price: 45000,
      image: "assets/products/adire-dress.jpeg",
      description: "Elegant African-inspired adire fashion.",
      tag: "Featured",
      sizes: ["S", "M", "L", "XL"]
    },
    {
      id: 2,
      name: "Ankara Two-Piece",
      price: 55000,
      image: "assets/products/ankara-gown.jpeg",
      description: "A contemporary interpretation of Ankara style.",
      tag: "Popular",
      sizes: ["S", "M", "L", "XL"]
    },
    {
      id: 3,
      name: "Contemporary Denim Set",
      price: 60000,
      image: "assets/products/denim-set.jpeg",
      description: "Modern styling with effortless confidence.",
      tag: "New",
      sizes: ["S", "M", "L", "XL"]
    }
  ];

  const productMap = new Map(products.map(product => [product.id, product]));
  const backend = window.AureaSupabase;
  const originalDocumentTitle = typeof document === "undefined" ? "" : document.title;
  const guestCartKey = "aureaGuestCart";
  const legacyCartKey = "aureaCart";
  let settingsState = { ...defaultSettings };
  let settingsLoaded = false;
  let productsLoaded = false;
  let productCatalog = [...products];
  let cartCache = [];
  let cartUserId = null;
  let orderCache = [];

  function getClient() {
    if (!backend?.client) {
      throw new Error(backend?.error || "Supabase is not configured.");
    }
    return backend.client;
  }

  function getBackendStatus() {
    return {
      configured: Boolean(backend?.client),
      error: backend?.error || null,
      settingsLoaded,
      productsLoaded
    };
  }

  function notifyStorageUpdate(key) {
    window.dispatchEvent(new CustomEvent("aurea-storage-updated", {
      detail: { key }
    }));
  }

  function settingsFromRow(row) {
    return {
      ...defaultSettings,
      companyName: row.company_name,
      businessDescription: row.business_description,
      companyLogo: row.company_logo,
      headerImage: row.header_image,
      businessEmail: row.business_email,
      businessPhone: row.business_phone,
      businessAddress: row.business_address,
      whatsappNumber: row.whatsapp_number,
      currency: row.currency,
      currencySymbol: row.currency_symbol,
      timezone: row.timezone,
      language: row.language,
      storeStatus: row.store_open ? "Open" : "Closed",
      announcementMessage: row.announcement_message,
      announcementEnabled: row.announcement_enabled,
      deliveryFee: Number(row.delivery_fee),
      freeDeliveryMinimum: Number(row.free_delivery_minimum),
      estimatedDeliveryTime: row.estimated_delivery_time,
      deliveryAvailabilityMessage: row.delivery_availability_message,
      instagramUrl: row.instagram_url,
      facebookUrl: row.facebook_url,
      tiktokUrl: row.tiktok_url,
      xUrl: row.x_url,
      primaryColor: row.primary_color,
      secondaryColor: row.secondary_color,
      buttonColor: row.button_color
    };
  }

  function settingsToRow(settings, updatedBy) {
    return {
      company_name: settings.companyName,
      business_description: settings.businessDescription,
      company_logo: settings.companyLogo,
      header_image: settings.headerImage,
      business_email: settings.businessEmail,
      business_phone: settings.businessPhone,
      business_address: settings.businessAddress,
      whatsapp_number: settings.whatsappNumber,
      currency: settings.currency,
      currency_symbol: settings.currencySymbol,
      timezone: settings.timezone,
      language: settings.language,
      store_open: settings.storeStatus === "Open",
      announcement_message: settings.announcementMessage,
      announcement_enabled: settings.announcementEnabled,
      delivery_fee: settings.deliveryFee,
      free_delivery_minimum: settings.freeDeliveryMinimum,
      estimated_delivery_time: settings.estimatedDeliveryTime,
      delivery_availability_message: settings.deliveryAvailabilityMessage,
      instagram_url: settings.instagramUrl,
      facebook_url: settings.facebookUrl,
      tiktok_url: settings.tiktokUrl,
      x_url: settings.xUrl,
      primary_color: settings.primaryColor,
      secondary_color: settings.secondaryColor,
      button_color: settings.buttonColor,
      updated_by: updatedBy
    };
  }

  function getSettings() {
    return { ...settingsState };
  }

  async function loadSettings() {
    const client = getClient();
    const { data, error } = await client
      .from("company_settings")
      .select("*")
      .eq("id", 1)
      .single();

    if (error) throw new Error(`Could not load company settings: ${error.message}`);
    settingsState = settingsFromRow(data);
    settingsLoaded = true;
    notifyStorageUpdate(SETTINGS_KEY);
    return getSettings();
  }

  async function saveSettings(settings) {
    const client = getClient();
    const profile = await getCurrentProfile();
    if (profile?.role !== "admin") {
      throw new Error("Only an authenticated administrator can update company settings.");
    }

    const { data, error } = await client
      .from("company_settings")
      .update({
        ...settingsToRow({ ...defaultSettings, ...settings }, profile.id),
        updated_at: new Date().toISOString()
      })
      .eq("id", 1)
      .select("*")
      .single();

    if (error) throw new Error(`Could not save company settings: ${error.message}`);
    settingsState = settingsFromRow(data);
    settingsLoaded = true;
    notifyStorageUpdate(SETTINGS_KEY);
    return getSettings();
  }

  async function resetSettings() {
    return saveSettings({ ...defaultSettings });
  }

  function applySettings(root = document) {
    const settings = getSettings();
    const documentRoot = root.documentElement || root;
    const style = documentRoot.style;
    const colorMatch = /^#([\da-f]{6})$/i.exec(settings.buttonColor);
    const colorChannels = colorMatch
      ? [0, 2, 4].map(offset => parseInt(colorMatch[1].slice(offset, offset + 2), 16) / 255)
      : [0.91, 0.78, 0.3];
    const luminance = colorChannels
      .map(channel => channel <= 0.04045
        ? channel / 12.92
        : ((channel + 0.055) / 1.055) ** 2.4)
      .reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);
    const buttonTextColor = luminance > 0.179 ? "#171717" : "#ffffff";

    style.setProperty("--gold", settings.primaryColor);
    style.setProperty("--gold-light", settings.secondaryColor);
    style.setProperty("--button-color", settings.buttonColor);
    style.setProperty("--button-text-color", buttonTextColor);
    style.setProperty("--secondary-brand-color", settings.secondaryColor);
    style.setProperty("--customer-gold", settings.primaryColor);
    style.setProperty("--customer-gold-light", settings.secondaryColor);
    style.setProperty("--customer-button-color", settings.buttonColor);
    style.setProperty("--customer-button-text-color", buttonTextColor);
    style.setProperty("--checkout-accent", settings.primaryColor);

    root.querySelectorAll("[data-company-name]").forEach(element => {
      element.textContent = settings.companyName;
    });
    const walker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode(node) {
          return node.parentElement?.closest("script, style")
            ? NodeFilter.FILTER_REJECT
            : NodeFilter.FILTER_ACCEPT;
        }
      }
    );
    let textNode;
    while ((textNode = walker.nextNode())) {
      textNode.nodeValue = textNode.nodeValue.replace(/AUREA BY BSL/g, settings.companyName);
    }
    root.querySelectorAll("[alt], [content], [aria-label], [title]").forEach(element => {
      ["alt", "content", "aria-label", "title"].forEach(attribute => {
        const value = element.getAttribute(attribute);
        if (value?.includes("AUREA BY BSL")) {
          element.setAttribute(attribute, value.replace(/AUREA BY BSL/g, settings.companyName));
        }
      });
    });
    root.querySelectorAll("[data-company-logo]").forEach(image => {
      image.src = settings.companyLogo || defaultSettings.companyLogo;
      image.alt = settings.companyName;
    });
    root.querySelectorAll("[data-company-header-image]").forEach(image => {
      image.src = settings.headerImage || defaultSettings.headerImage;
    });

    const announcement = root.querySelector("[data-company-announcement]");
    if (announcement) {
      announcement.textContent = settings.announcementMessage;
      announcement.hidden = !settings.announcementEnabled;
    }

    root.querySelectorAll("[data-company-field]").forEach(element => {
      const field = element.dataset.companyField;
      const value = settings[field] || "";
      if (element.matches("a")) {
        element.href = field === "businessEmail"
          ? `mailto:${value}`
          : field === "businessPhone"
            ? `tel:${value}`
            : field === "whatsappNumber"
              ? `https://wa.me/${value.replace(/\D/g, "")}`
              : value;
        element.hidden = !value;
      } else {
        element.textContent = value;
        element.hidden = !value;
      }
    });

    root.querySelectorAll("[data-company-social]").forEach(link => {
      const url = settings[link.dataset.companySocial] || "";
      try {
        const parsedUrl = new URL(url);
        const safeUrl = ["http:", "https:"].includes(parsedUrl.protocol);
        link.href = safeUrl ? parsedUrl.href : "#";
        link.hidden = !safeUrl;
      } catch {
        link.href = "#";
        link.hidden = true;
      }
    });

    root.querySelectorAll("[data-company-price]").forEach(element => {
      element.textContent = formatPrice(Number(element.dataset.companyPrice) || 0);
    });

    if (settings.language && root.documentElement) {
      root.documentElement.lang = settings.language;
    }
    if (typeof document !== "undefined" && root === document) {
      document.title = originalDocumentTitle.replace(/AUREA BY BSL/g, settings.companyName);
    }

    return settings;
  }

  function normalizeCart(items) {
    if (!Array.isArray(items)) {
      throw new Error("Saved cart data is invalid and could not be loaded.");
    }

    return items.map(item => {
      const rawId = String(item?.id ?? "").trim();
      const id = /^\d+$/.test(rawId) ? Number(rawId) : rawId;
      const quantity = Number(item?.quantity);
      const product = productMap.get(id);

      if (!rawId || rawId.length > 120 || !Number.isInteger(quantity) || quantity < 1) {
        throw new Error("Saved cart data contains an invalid item.");
      }

      const requestedSize = String(item?.size || "");
      const size = product
        ? product.sizes.includes(requestedSize) ? requestedSize : "Size not selected"
        : requestedSize.slice(0, 20) || "Size not selected";
      return { id, quantity, size };
    });
  }

  function mergeCarts(firstCart, secondCart) {
    const merged = new Map();
    [...firstCart, ...secondCart].forEach(item => {
      const key = `${item.id}:${item.size}`;
      const current = merged.get(key);
      merged.set(key, {
        ...item,
        quantity: Math.min(50, (current?.quantity || 0) + item.quantity)
      });
    });
    return [...merged.values()];
  }

  function readGuestCart() {
    let sessionCart;
    try {
      const serialized = window.sessionStorage.getItem(guestCartKey);
      if (serialized !== null) sessionCart = JSON.parse(serialized);
    } catch (error) {
      throw new Error("The temporary cart could not be read from this tab.", {
        cause: error
      });
    }
    if (sessionCart !== undefined) return normalizeCart(sessionCart);

    let legacySerialized;
    try {
      legacySerialized = window.localStorage.getItem(legacyCartKey);
    } catch (error) {
      throw new Error("The previous browser cart could not be accessed.", {
        cause: error
      });
    }
    if (legacySerialized === null) return [];

    let legacyCart;
    try {
      legacyCart = normalizeCart(JSON.parse(legacySerialized));
    } catch (error) {
      throw new Error(`The previous browser cart could not be migrated: ${error.message}`, {
        cause: error
      });
    }

    try {
      window.sessionStorage.setItem(guestCartKey, JSON.stringify(legacyCart));
      window.localStorage.removeItem(legacyCartKey);
    } catch (error) {
      throw new Error("The previous browser cart could not be safely migrated.", {
        cause: error
      });
    }
    return legacyCart;
  }

  async function getCurrentUser() {
    const client = getClient();
    const { data, error } = await client.auth.getUser();
    if (error?.name === "AuthSessionMissingError" || error?.code === "session_not_found") {
      return null;
    }
    if (error) throw new Error(`Could not verify the current user: ${error.message}`);
    return data.user;
  }

  async function getCurrentProfile() {
    const client = getClient();
    const user = await getCurrentUser();
    if (!user) return null;

    const { data, error } = await client
      .from("profiles")
      .select("id,email,full_name,phone,address,role")
      .eq("id", user.id)
      .single();

    if (error) throw new Error(`Could not load the customer profile: ${error.message}`);
    return data;
  }

  function onAuthStateChange(callback) {
    const client = getClient();
    const { data } = client.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        cartUserId = null;
        cartCache = [];
        orderCache = [];
        notifyStorageUpdate("aureaCart");
        notifyStorageUpdate("aureaOrders");
      }
      window.setTimeout(() => callback(event, session), 0);
    });
    return () => data.subscription.unsubscribe();
  }

  async function loadCart() {
    if (backend?.client && !productsLoaded) await loadProducts();
    const guestCart = readGuestCart();
    cartUserId = null;

    if (!backend?.client) {
      cartCache = guestCart;
      notifyStorageUpdate("aureaCart");
      return getCart();
    }

    const user = await getCurrentUser();
    if (!user) {
      cartCache = guestCart;
      notifyStorageUpdate("aureaCart");
      return getCart();
    }

    const client = getClient();
    const { data, error } = await client
      .from("carts")
      .select("items")
      .eq("customer_id", user.id)
      .maybeSingle();

    if (error) throw new Error(`Could not load your saved cart: ${error.message}`);

    let savedCart = data ? normalizeCart(data.items) : [];
    if (guestCart.length > 0) {
      savedCart = data ? mergeCarts(savedCart, guestCart) : guestCart;
      const { error: saveError } = await client.from("carts").upsert({
        customer_id: user.id,
        items: savedCart,
        updated_at: new Date().toISOString()
      }, { onConflict: "customer_id" });
      if (saveError) {
        throw new Error(`Your previous cart could not be migrated: ${saveError.message}`);
      }
      try {
        window.sessionStorage.removeItem(guestCartKey);
      } catch (storageError) {
        throw new Error("The cloud cart was saved, but the temporary cart could not be cleared.", {
          cause: storageError
        });
      }
    }

    cartUserId = user.id;
    cartCache = savedCart;
    notifyStorageUpdate("aureaCart");
    return getCart();
  }

  function getCart() {
    return cartCache.map(item => ({ ...item }));
  }

  async function saveCart(items) {
    const nextCart = normalizeCart(items);

    if (cartUserId) {
      const client = getClient();
      const { error } = await client.from("carts").upsert({
        customer_id: cartUserId,
        items: nextCart,
        updated_at: new Date().toISOString()
      }, { onConflict: "customer_id" });
      if (error) throw new Error(`Could not save your cart: ${error.message}`);
    } else {
      try {
        window.sessionStorage.setItem(guestCartKey, JSON.stringify(nextCart));
      } catch (error) {
        throw new Error("Could not save the temporary cart in this tab.", { cause: error });
      }
    }

    cartCache = nextCart;
    notifyStorageUpdate("aureaCart");
    return getCart();
  }

  function orderFromRow(row) {
    return {
      id: row.id,
      orderNumber: row.order_number,
      placedAt: row.created_at,
      customer: {
        name: row.customer_name,
        email: row.customer_email,
        phone: row.customer_phone,
        address: row.delivery_address,
        deliveryMethod: row.delivery_method
      },
      items: (row.order_items || []).map(item => ({
        id: item.product_id,
        name: item.product_name,
        image: item.product_image,
        price: Number(item.unit_price),
        size: item.size,
        quantity: Number(item.quantity),
        subtotal: Number(item.subtotal)
      })),
      subtotal: Number(row.subtotal),
      deliveryFee: Number(row.delivery_fee),
      total: Number(row.total),
      currency: row.currency,
      currencySymbol: row.currency_symbol,
      paymentStatus: row.payment_status,
      deliveryStatus: row.delivery_status
    };
  }

  function getOrders() {
    return orderCache.map(order => ({ ...order }));
  }

  async function loadOrders() {
    const client = getClient();
    const user = await getCurrentUser();
    if (!user) throw new Error("Sign in to view your orders.");
    const { data, error } = await client
      .from("orders")
      .select("id,order_number,customer_name,customer_email,customer_phone,delivery_address,delivery_method,subtotal,delivery_fee,total,currency,currency_symbol,payment_status,delivery_status,created_at,order_items(product_id,product_name,product_image,size,unit_price,quantity,subtotal)")
      .order("created_at", { ascending: false });

    if (error) throw new Error(`Could not load your orders: ${error.message}`);
    orderCache = data.map(orderFromRow);
    notifyStorageUpdate("aureaOrders");
    return getOrders();
  }

  async function loadAdminOrders() {
    const client = getClient();
    const profile = await getCurrentProfile();
    if (profile?.role !== "admin") {
      throw new Error("Only an authenticated administrator can view all orders.");
    }
    const { data, error } = await client
      .from("orders")
      .select("id,order_number,customer_name,customer_email,customer_phone,delivery_address,delivery_method,subtotal,delivery_fee,total,currency,currency_symbol,payment_status,delivery_status,created_at,order_items(product_id,product_name,product_image,size,unit_price,quantity,subtotal)")
      .order("created_at", { ascending: false });

    if (error) throw new Error(`Could not load admin orders: ${error.message}`);
    return data.map(orderFromRow);
  }

  async function updateOrderStatus(orderId, status) {
    const client = getClient();
    const profile = await getCurrentProfile();
    if (profile?.role !== "admin") {
      throw new Error("Only an authenticated administrator can update orders.");
    }
    if (!["Awaiting store confirmation", "Processing", "Dispatched", "Delivered", "Cancelled"].includes(status)) {
      throw new Error("Choose a supported order status.");
    }
    const { error } = await client
      .from("orders")
      .update({ delivery_status: status })
      .eq("id", orderId);
    if (error) throw new Error(`Could not update order status: ${error.message}`);
  }

  async function placeOrder(details) {
    const client = getClient();
    const user = await getCurrentUser();
    if (!user) throw new Error("Sign in before placing an order.");

    const { data, error } = await client.rpc("place_order", {
      p_customer_name: details.name,
      p_customer_email: details.email,
      p_customer_phone: details.phone,
      p_delivery_address: details.address,
      p_delivery_method: details.deliveryMethod,
      p_items: details.items.map(item => ({
        id: String(item.id),
        size: item.size,
        quantity: item.quantity
      }))
    });
    if (error) throw new Error(`Could not place your order: ${error.message}`);

    const order = {
      id: data.id,
      orderNumber: data.order_number,
      placedAt: data.created_at,
      customer: {
        name: details.name,
        email: details.email,
        phone: details.phone,
        address: details.address,
        deliveryMethod: details.deliveryMethod
      },
      items: data.items.map(item => ({
        id: item.product_id,
        name: item.product_name,
        image: item.product_image,
        price: Number(item.unit_price),
        size: item.size,
        quantity: Number(item.quantity),
        subtotal: Number(item.subtotal)
      })),
      subtotal: Number(data.subtotal),
      deliveryFee: Number(data.delivery_fee),
      total: Number(data.total),
      currency: data.currency,
      currencySymbol: data.currency_symbol,
      paymentStatus: "Not paid",
      deliveryStatus: "Awaiting store confirmation"
    };
    orderCache = [order, ...orderCache.filter(item => item.id !== order.id)];
    notifyStorageUpdate("aureaOrders");
    return order;
  }

  async function loadProducts() {
    const client = getClient();
    const { data, error } = await client
      .from("products")
      .select("id,name,description,price,image,tag,sizes,inventory,is_active,sort_order")
      .eq("is_active", true)
      .order("sort_order", { ascending: true });

    if (error) throw new Error(`Could not load products from Supabase: ${error.message}`);
    productCatalog = data.map(row => ({
      id: /^\d+$/.test(row.id) ? Number(row.id) : row.id,
      name: row.name,
      description: row.description,
      price: Number(row.price),
      image: row.image || PRODUCT_PLACEHOLDER,
      tag: row.tag,
      sizes: row.sizes,
      inventory: Number(row.inventory)
    }));
    productMap.clear();
    productCatalog.forEach(product => productMap.set(product.id, product));
    productsLoaded = true;
    return getProducts();
  }

  function handleProductImageErrors(container) {
    if (!container) return;
    container.querySelectorAll("img[data-product-image]").forEach(image => {
      image.addEventListener("error", () => {
        if (image.dataset.productImageFallback === "true") return;
        image.dataset.productImageFallback = "true";
        image.src = PRODUCT_PLACEHOLDER;
      }, { once: true });
    });
  }

  async function loadAdminProducts() {
    const client = getClient();
    const profile = await getCurrentProfile();
    if (profile?.role !== "admin") {
      throw new Error("Only an authenticated administrator can manage products.");
    }
    const { data, error } = await client
      .from("products")
      .select("id,name,description,price,image,tag,sizes,inventory,is_active,sort_order")
      .order("sort_order", { ascending: true });
    if (error) throw new Error(`Could not load products for administration: ${error.message}`);
    return data.map(row => ({
      id: /^\d+$/.test(row.id) ? Number(row.id) : row.id,
      name: row.name,
      description: row.description,
      price: Number(row.price),
      image: row.image,
      tag: row.tag,
      sizes: row.sizes,
      inventory: Number(row.inventory),
      isActive: row.is_active
    }));
  }

  async function updateProduct(productId, changes, onProgress) {
    const client = getClient();
    const profile = await getCurrentProfile();
    if (profile?.role !== "admin") {
      throw new Error("Only an authenticated administrator can update products.");
    }
    const update = {};
    let uploadedImage = null;
    if (Object.hasOwn(changes, "price")) {
      const price = Number(changes.price);
      if (!Number.isFinite(price) || price < 0) throw new Error("Enter a valid product price.");
      update.price = price;
    }
    if (Object.hasOwn(changes, "inventory")) {
      const inventory = Number(changes.inventory);
      if (!Number.isInteger(inventory) || inventory < 0) {
        throw new Error("Inventory must be a non-negative whole number.");
      }
      update.inventory = inventory;
    }
    if (Object.hasOwn(changes, "isActive")) {
      if (typeof changes.isActive !== "boolean") throw new Error("Product visibility is invalid.");
      update.is_active = changes.isActive;
    }
    if (Object.hasOwn(changes, "image")) {
      const image = String(changes.image || "").trim();
      if (!image || image.length > 2048 || image.startsWith("//") ||
        (/^[a-z][a-z\d+.-]*:/i.test(image) && !/^https?:\/\//i.test(image))) {
        throw new Error("The product image URL is invalid.");
      }
      update.image = image;
    }
    if (Object.hasOwn(changes, "imageFile")) {
      validateProductImageFile(changes.imageFile);
    }
    if (Object.keys(update).length === 0 && !Object.hasOwn(changes, "imageFile")) {
      throw new Error("There are no product changes to save.");
    }

    if (Object.hasOwn(changes, "imageFile")) {
      uploadedImage = await uploadProductAsset(productId, changes.imageFile, onProgress);
      update.image = uploadedImage.publicUrl;
    }
    const { error } = await client.from("products")
      .update({ ...update, updated_at: new Date().toISOString() })
      .eq("id", String(productId));
    if (error) {
      let cleanupMessage = "";
      if (uploadedImage) {
        try {
          await removeProductImageIfUnused(productId, uploadedImage.publicUrl);
        } catch (cleanupError) {
          cleanupMessage = ` The uploaded image could not be cleaned up: ${cleanupError.message}`;
        }
      }
      throw new Error(`Could not update product: ${error.message}.${cleanupMessage}`);
    }

    const key = /^\d+$/.test(String(productId)) ? Number(productId) : String(productId);
    const product = productMap.get(key);
    if (product) {
      if (update.price !== undefined) product.price = update.price;
      if (update.inventory !== undefined) product.inventory = update.inventory;
      if (update.image !== undefined) product.image = update.image;
    }
    return { ...update };
  }

  async function requireProductAdmin(action) {
    const profile = await getCurrentProfile();
    if (profile?.role !== "admin") {
      throw new Error(`Only an authenticated administrator can ${action} products.`);
    }
  }

  function validateProductImageFile(file) {
    if (!file || !PRODUCT_IMAGE_EXTENSIONS[file.type]) {
      throw new Error("Choose a JPG, JPEG, PNG or WEBP product image.");
    }
    if (file.size <= 0 || file.size > PRODUCT_IMAGE_MAX_SIZE) {
      throw new Error("Product images must be larger than 0 bytes and no larger than 5 MB.");
    }
  }

  async function uploadProductAsset(productId, file, onProgress) {
    validateProductImageFile(file);
    const ownerId = String(productId);
    if (!/^[A-Za-z0-9._-]{1,120}$/.test(ownerId) || ownerId === "." || ownerId === "..") {
      throw new Error("This product has an invalid ID for image storage.");
    }
    const client = getClient();
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    if (sessionError) throw new Error(`Could not verify the upload session: ${sessionError.message}`);
    const accessToken = sessionData.session?.access_token;
    if (!accessToken) throw new Error("Sign in as an administrator before uploading product images.");

    const extension = PRODUCT_IMAGE_EXTENSIONS[file.type];
    const uniqueId = globalThis.crypto?.randomUUID?.();
    if (!uniqueId) throw new Error("Secure product image filenames are unavailable in this browser.");
    const path = `products/${ownerId}/${uniqueId}.${extension}`;
    const baseUrl = String(backend.config.url).replace(/\/+$/, "");
    const encodedPath = path.split("/").map(encodeURIComponent).join("/");
    const uploadUrl = `${baseUrl}/storage/v1/object/company-assets/${encodedPath}`;

    await new Promise((resolve, reject) => {
      const request = new XMLHttpRequest();
      request.open("POST", uploadUrl);
      request.setRequestHeader("apikey", backend.config.publishableKey);
      request.setRequestHeader("Authorization", `Bearer ${accessToken}`);
      request.setRequestHeader("Content-Type", file.type);
      request.setRequestHeader("cache-control", "3600");
      request.setRequestHeader("x-upsert", "false");
      request.upload.addEventListener("progress", event => {
        if (event.lengthComputable && typeof onProgress === "function") {
          onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
        }
      });
      request.addEventListener("load", () => {
        if (request.status >= 200 && request.status < 300) {
          if (typeof onProgress === "function") onProgress(100);
          resolve();
          return;
        }
        let message = request.statusText || "Storage upload failed.";
        try {
          const response = JSON.parse(request.responseText);
          message = response.message || response.error || message;
        } catch {
          if (request.responseText) message = request.responseText;
        }
        reject(new Error(`Could not upload the product image: ${message}`));
      });
      request.addEventListener("error", () => {
        reject(new Error("The product image upload failed because of a network error."));
      });
      request.addEventListener("abort", () => {
        reject(new Error("The product image upload was cancelled."));
      });
      if (typeof onProgress === "function") onProgress(0);
      request.send(file);
    });

    const { data } = client.storage.from("company-assets").getPublicUrl(path);
    if (!data?.publicUrl) throw new Error("Supabase did not return a public URL for the uploaded product image.");
    return { path, publicUrl: data.publicUrl };
  }

  function getProductAssetPath(imageUrl) {
    if (!backend?.config?.url || !imageUrl) return null;
    try {
      const image = new URL(imageUrl);
      const projectOrigin = new URL(backend.config.url).origin;
      if (image.origin !== projectOrigin) return null;
      const decodedPath = decodeURIComponent(image.pathname);
      const prefix = "/storage/v1/object/public/company-assets/";
      if (!decodedPath.startsWith(prefix)) return null;
      const objectPath = decodedPath.slice(prefix.length);
      const segments = objectPath.split("/");
      if (segments.length !== 3 || segments[0] !== "products" ||
        segments.some(segment => !segment || segment === "." || segment === "..")) {
        return null;
      }
      return objectPath;
    } catch {
      return null;
    }
  }

  async function removeProductImageIfUnused(productId, imageUrl) {
    const path = getProductAssetPath(imageUrl);
    if (!path || path.split("/")[1] !== String(productId)) return "retained";

    const client = getClient();
    const { data: productsWithImages, error: lookupError } = await client
      .from("products")
      .select("image");
    if (lookupError) {
      throw new Error(`Could not verify whether the product image is used elsewhere: ${lookupError.message}`);
    }
    if (!Array.isArray(productsWithImages)) {
      throw new Error("Could not verify whether the product image is used elsewhere.");
    }
    const isUsedElsewhere = productsWithImages.some(product =>
      getProductAssetPath(product.image) === path
    );
    if (isUsedElsewhere) return "shared";

    const { error: removeError } = await client.storage
      .from("company-assets")
      .remove([path]);
    if (removeError) throw new Error(`Could not remove the unused product image: ${removeError.message}`);
    return "removed";
  }

  async function createProduct(product, onProgress) {
    const client = getClient();
    await requireProductAdmin("create");
    const name = String(product.name || "").trim();
    const sizes = Array.isArray(product.sizes)
      ? [...new Set(product.sizes.map(size => String(size).trim()).filter(Boolean))]
      : [];
    const price = Number(product.price);
    const inventory = Number(product.inventory);
    if (name.length < 2 || name.length > 120) throw new Error("Product name must be 2–120 characters.");
    if (!Number.isFinite(price) || price < 0) throw new Error("Enter a valid product price.");
    if (!Number.isInteger(inventory) || inventory < 0) throw new Error("Inventory must be a non-negative whole number.");
    if (!sizes.length || sizes.some(size => size.length > 20)) throw new Error("Enter one or more valid product sizes.");
    validateProductImageFile(product.imageFile);
    const id = globalThis.crypto?.randomUUID?.();
    if (!id) throw new Error("Secure product IDs are unavailable in this browser.");
    const uploadedImage = await uploadProductAsset(id, product.imageFile, onProgress);
    const { error } = await client.from("products").insert({
      id,
      name,
      description: String(product.description || "").trim(),
      price,
      image: uploadedImage.publicUrl,
      tag: String(product.tag || "").trim(),
      sizes,
      inventory,
      is_active: true,
      sort_order: 1000
    });
    if (error) {
      let cleanupMessage = "";
      try {
        await removeProductImageIfUnused(id, uploadedImage.publicUrl);
      } catch (cleanupError) {
        cleanupMessage = ` The uploaded image could not be cleaned up: ${cleanupError.message}`;
      }
      throw new Error(`Could not create product: ${error.message}.${cleanupMessage}`);
    }
    return id;
  }

  async function deleteProduct(productId) {
    const client = getClient();
    await requireProductAdmin("delete");
    const { data, error } = await client.rpc("delete_product_if_unused", {
      p_product_id: String(productId)
    });
    if (error) throw new Error(`Could not safely delete the product: ${error.message}`);
    if (!data?.deleted) {
      if (data?.reason === "order_history") {
        throw new Error("This product has order history and cannot be deleted. Delist it to preserve the historical order items.");
      }
      throw new Error("The product was not deleted because it could not be verified as safe to remove.");
    }

    let imageCleanup = "retained";
    try {
      imageCleanup = await removeProductImageIfUnused(productId, data.image);
    } catch (cleanupError) {
      return { imageCleanup: "error", cleanupError: cleanupError.message };
    }
    return { imageCleanup };
  }

  function getProducts() {
    return productCatalog.map(product => ({ ...product, sizes: [...product.sizes] }));
  }

  async function uploadCompanyImage(file, imageType) {
    const client = getClient();
    const profile = await getCurrentProfile();
    if (profile?.role !== "admin") {
      throw new Error("Only an authenticated administrator can upload company images.");
    }
    const extension = {
      "image/png": "png",
      "image/jpeg": "jpg",
      "image/webp": "webp"
    }[file.type];
    if (!extension || file.size > 1024 * 1024) {
      throw new Error("Company images must be PNG, JPEG or WebP and no larger than 1 MB.");
    }
    const uniqueId = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const path = `company/${imageType}/${uniqueId}.${extension}`;
    const { error } = await client.storage
      .from("company-assets")
      .upload(path, file, { contentType: file.type, upsert: false });
    if (error) throw new Error(`Could not upload the company image: ${error.message}`);

    const { data } = client.storage.from("company-assets").getPublicUrl(path);
    return data.publicUrl;
  }

  async function signUp(email, password, fullName) {
    const client = getClient();
    const { data, error } = await client.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName } }
    });
    if (error) throw new Error(`Could not create your account: ${error.message}`);
    return data;
  }

  async function signIn(email, password) {
    const client = getClient();
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw new Error(`Could not sign in: ${error.message}`);
    return data;
  }

  async function signOut() {
    const client = getClient();
    const { error } = await client.auth.signOut();
    if (error) throw new Error(`Could not sign out: ${error.message}`);
    cartUserId = null;
    orderCache = [];
    cartCache = [];
    notifyStorageUpdate("aureaCart");
  }

  async function sendPasswordReset(email, redirectTo) {
    const client = getClient();
    const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) throw new Error(`Could not send the password reset email: ${error.message}`);
  }

  async function updatePassword(password) {
    const client = getClient();
    const { error } = await client.auth.updateUser({ password });
    if (error) throw new Error(`Could not update your password: ${error.message}`);
  }

  async function reauthenticate(email, password) {
    const client = getClient();
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw new Error("The current password is incorrect.");
  }

  async function updateProfile(profile) {
    const client = getClient();
    const user = await getCurrentUser();
    if (!user) throw new Error("Sign in to update your profile.");

    const { error } = await client
      .from("profiles")
      .update({
        full_name: profile.fullName,
        phone: profile.phone,
        address: profile.address
      })
      .eq("id", user.id);
    if (error) throw new Error(`Could not update your profile: ${error.message}`);
    return getCurrentProfile();
  }

  async function updateEmail(email) {
    const client = getClient();
    const { error } = await client.auth.updateUser({ email });
    if (error) throw new Error(`Could not update your email: ${error.message}`);
  }

  function formatPrice(amount) {
    const settings = getSettings();
    return formatAmount(amount, settings.currency, settings.currencySymbol, settings.language);
  }

  function formatOrderPrice(order, amount) {
    return formatAmount(
      amount,
      order.currency || getSettings().currency,
      order.currencySymbol || getSettings().currencySymbol,
      getSettings().language
    );
  }

  function formatAmount(amount, currency, symbol, language) {
    const fractionDigits = new Intl.NumberFormat(language || "en", {
      style: "currency",
      currency
    }).resolvedOptions().maximumFractionDigits;
    const number = new Intl.NumberFormat(language || "en-NG", {
      maximumFractionDigits: fractionDigits
    }).format(amount);
    return `${symbol}${number}`;
  }

  window.AureaShop = Object.freeze({
    settingsKey: SETTINGS_KEY,
    defaultSettings,
    productPlaceholder: PRODUCT_PLACEHOLDER,
    handleProductImageErrors,
    get products() {
      return getProducts();
    },
    isBackendConfigured: () => Boolean(backend?.client),
    backendError: () => backend?.error || "Supabase is not configured.",
    getBackendStatus,
    getProduct: id => {
      const rawId = String(id ?? "").trim();
      return productMap.get(/^\d+$/.test(rawId) ? Number(rawId) : rawId);
    },
    getSettings,
    loadSettings,
    saveSettings,
    resetSettings,
    applySettings,
    getCart,
    loadCart,
    saveCart,
    getOrders,
    loadOrders,
    loadAdminOrders,
    updateOrderStatus,
    placeOrder,
    loadProducts,
    getProducts,
    loadAdminProducts,
    updateProduct,
    createProduct,
    deleteProduct,
    uploadCompanyImage,
    getCurrentUser,
    getCurrentProfile,
    onAuthStateChange,
    signUp,
    signIn,
    signOut,
    sendPasswordReset,
    updatePassword,
    reauthenticate,
    updateProfile,
    updateEmail,
    formatPrice,
    formatOrderPrice
  });
})();
