document.addEventListener("DOMContentLoaded", () => {
  const sidebar = document.getElementById("adminSidebar");
  const menuToggle = document.getElementById("adminMenuToggle");
  const sidebarOverlay = document.getElementById("adminSidebarOverlay");
  const navigationItems = document.querySelectorAll(".admin-nav-item");
  const pages = document.querySelectorAll(".admin-page");
  const pageTitle = document.getElementById("adminPageTitle");
  const mobileViewport = window.matchMedia("(max-width: 760px)");

  if (!sidebar || !menuToggle || !sidebarOverlay) return;

  function setSidebarOpen(open) {
    const isOpen = open && mobileViewport.matches;

    sidebar.classList.toggle("open", isOpen);
    sidebarOverlay.classList.toggle("active", isOpen);
    sidebar.setAttribute(
      "aria-hidden",
      String(mobileViewport.matches && !isOpen)
    );
    sidebarOverlay.setAttribute("aria-hidden", String(!isOpen));
    menuToggle.setAttribute("aria-expanded", String(isOpen));
    menuToggle.setAttribute(
      "aria-label",
      isOpen ? "Close navigation" : "Open navigation"
    );
    menuToggle.textContent = isOpen ? "×" : "☰";
    document.body.classList.toggle("admin-menu-open", isOpen);
  }

  menuToggle.addEventListener("click", () => {
    setSidebarOpen(!sidebar.classList.contains("open"));
  });

  sidebarOverlay.addEventListener("click", () => {
    setSidebarOpen(false);
    menuToggle.focus();
  });

  navigationItems.forEach(item => {
    item.addEventListener("click", () => {
      const selectedPage = document.getElementById(item.dataset.page);

      if (!selectedPage) return;

      navigationItems.forEach(navigationItem => {
        const isCurrent = navigationItem === item;
        navigationItem.classList.toggle("active", isCurrent);

        if (isCurrent) {
          navigationItem.setAttribute("aria-current", "page");
        } else {
          navigationItem.removeAttribute("aria-current");
        }
      });

      pages.forEach(page => {
        page.classList.toggle("active", page === selectedPage);
      });

      if (pageTitle) {
        pageTitle.textContent = item.textContent.trim();
        pageTitle.focus({ preventScroll: true });
      }

      setSidebarOpen(false);
    });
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

  setSidebarOpen(false);
});
