document.addEventListener("DOMContentLoaded", () => {
  const sidebar = document.getElementById("customerSidebar");
  const menuToggle = document.getElementById("customerMenuToggle");
  const sidebarOverlay = document.getElementById("customerSidebarOverlay");
  const navigationItems = document.querySelectorAll(".customer-nav-item");
  const pageTriggers = document.querySelectorAll("[data-customer-page]");
  const sections = document.querySelectorAll(".customer-section");
  const feedback = document.getElementById("customerFeedback");
  const mobileViewport = window.matchMedia("(max-width: 760px)");

  if (!sidebar || !menuToggle || !sidebarOverlay) return;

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

  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && sidebar.classList.contains("open")) {
      setSidebarOpen(false);
      menuToggle.focus();
    }
  });

  window.addEventListener("resize", () => {
    if (!mobileViewport.matches) {
      setSidebarOpen(false);
    }
  });

  function showBackendNotice(message) {
    if (feedback) {
      feedback.textContent = message;
    }
  }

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

  selectCustomerPage("overview");
});
