(() => {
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

  function readStoredJSON(key) {
    let serialized;

    try {
      serialized = window.localStorage.getItem(key);
    } catch (error) {
      throw new Error(`Browser storage is unavailable for ${key}.`, {
        cause: error
      });
    }

    if (serialized === null) return null;

    try {
      return JSON.parse(serialized);
    } catch (error) {
      throw new Error(`Saved ${key} data could not be read.`, {
        cause: error
      });
    }
  }

  function writeStoredJSON(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      throw new Error(`Could not save ${key} in this browser.`, {
        cause: error
      });
    }
  }

  function notifyStorageUpdate(key) {
    window.dispatchEvent(new CustomEvent("aurea-storage-updated", {
      detail: { key }
    }));
  }

  function getCart() {
    const storedCart = readStoredJSON("aureaCart");

    if (storedCart === null) return [];
    if (!Array.isArray(storedCart)) {
      throw new Error("Saved cart data is invalid. The cart was not changed.");
    }

    return storedCart.map(item => {
      const id = Number(item?.id);
      const quantity = Number(item?.quantity);

      if (!productMap.has(id) || !Number.isInteger(quantity) || quantity < 1) {
        throw new Error("Saved cart data contains an invalid item.");
      }

      const product = productMap.get(id);
      const size = product.sizes.includes(item.size)
        ? item.size
        : "Size not selected";

      return { id, quantity, size };
    });
  }

  function saveCart(cart) {
    writeStoredJSON("aureaCart", cart);
    notifyStorageUpdate("aureaCart");
  }

  function getOrders() {
    const storedOrders = readStoredJSON("aureaOrders");

    if (storedOrders === null) return [];
    if (
      !Array.isArray(storedOrders) ||
      storedOrders.some(order => (
        !order ||
        typeof order !== "object" ||
        typeof order.orderNumber !== "string" ||
        !Array.isArray(order.items) ||
        !Number.isFinite(Number(order.total)) ||
        order.items.some(item => (
          !item ||
          typeof item.name !== "string" ||
          !Number.isInteger(Number(item.quantity)) ||
          Number(item.quantity) < 1 ||
          !Number.isFinite(Number(item.subtotal))
        ))
      ))
    ) {
      throw new Error("Saved order data is invalid and could not be displayed.");
    }

    return storedOrders;
  }

  function saveOrders(orders) {
    writeStoredJSON("aureaOrders", orders);
    notifyStorageUpdate("aureaOrders");
  }

  function formatPrice(amount) {
    return new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency: "NGN",
      maximumFractionDigits: 0
    }).format(amount);
  }

  window.AureaShop = Object.freeze({
    products,
    getProduct: id => productMap.get(Number(id)),
    getCart,
    saveCart,
    getOrders,
    saveOrders,
    formatPrice
  });
})();
