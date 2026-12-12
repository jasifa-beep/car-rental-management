import { apiRequest, setStoredToken } from "./api.js";
import { escapeHtml, showToast } from "./ui.js";
import { renderAuthView } from "./views/auth.js";
import { renderCatalogView } from "./views/catalog.js";
import { renderCustomerView } from "./views/customer.js";
import { renderDashboardView } from "./views/dashboard.js";
import { renderAdminView } from "./views/admin.js";

const state = {
  user: null,
  route: "catalog",
  adminTab: "cars",
  authMode: "login",
  mobileMenuOpen: false,
};

function getNavItems() {
  const items = [{ id: "catalog", label: state.user?.RoleID === 1 ? "Katalog Armada" : "Katalog Mobil" }];
  if (state.user?.RoleID === 2) {
    items.push({ id: "my-bookings", label: "Portal Saya" });
  }
  if (state.user?.RoleID === 1) {
    items.push({ id: "dashboard", label: "Dashboard" });
    items.push({ id: "admin", label: "Manajemen Operasional" });
  }
  return items;
}

function renderNavbar() {
  const nav = document.getElementById("navbar");
  const items = getNavItems();

  nav.innerHTML = `
    <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
      <div class="flex items-center gap-6">
        <button id="brand-logo" class="flex items-center gap-2.5 text-left">
          <span class="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-black text-base shadow-xs">CR</span>
          <span class="leading-tight">
            <span class="block text-sm font-extrabold text-slate-900">CarRent Pro</span>
            <span class="block text-[10px] font-medium text-slate-500">Car Rental Management</span>
          </span>
        </button>

        <nav class="hidden md:flex items-center gap-1">
          ${items
            .map(
              (item) => `
            <button data-route="${item.id}" class="nav-link px-3.5 py-2 rounded-xl text-sm font-semibold transition ${
              state.route === item.id ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            }">${escapeHtml(item.label)}</button>
          `
            )
            .join("")}
        </nav>
      </div>

      <div class="flex items-center gap-2.5">
        ${
          state.user
            ? `
          <div class="hidden sm:flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-slate-100">
            <span class="px-2 py-0.5 rounded-md text-[11px] font-bold ${
              state.user.RoleID === 1 ? "bg-indigo-600 text-white" : "bg-emerald-600 text-white"
            }">${escapeHtml(state.user.RoleName || (state.user.RoleID === 1 ? "Admin" : "Customer"))}</span>
            <span class="text-xs font-semibold text-slate-800 max-w-[140px] truncate">${escapeHtml(state.user.Name)}</span>
          </div>
          <button id="logout-btn" class="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700 transition">Keluar</button>
        `
            : `
          <button id="nav-login-btn" class="px-3.5 py-2 rounded-xl text-sm font-semibold text-slate-700 hover:bg-slate-100 transition">Masuk</button>
          <button id="nav-register-btn" class="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-xs transition">Daftar</button>
        `
        }
        <button id="mobile-menu-btn" class="md:hidden p-2 rounded-xl border border-slate-200 text-slate-600" aria-label="Menu">
          <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16"/></svg>
        </button>
      </div>
    </div>

    ${
      state.mobileMenuOpen
        ? `<div class="md:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-1">
          ${items
            .map(
              (item) => `
            <button data-route="${item.id}" class="nav-link w-full text-left px-3 py-2 rounded-xl text-sm font-semibold ${
              state.route === item.id ? "bg-indigo-50 text-indigo-700" : "text-slate-600"
            }">${escapeHtml(item.label)}</button>
          `
            )
            .join("")}
        </div>`
        : ""
    }
  `;

  nav.querySelector("#brand-logo").addEventListener("click", () => navigate("catalog"));
  nav.querySelectorAll(".nav-link").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.mobileMenuOpen = false;
      navigate(btn.dataset.route);
    });
  });

  nav.querySelector("#mobile-menu-btn").addEventListener("click", () => {
    state.mobileMenuOpen = !state.mobileMenuOpen;
    renderNavbar();
  });

  nav.querySelector("#nav-login-btn")?.addEventListener("click", () => {
    state.authMode = "login";
    navigate("auth");
  });

  nav.querySelector("#nav-register-btn")?.addEventListener("click", () => {
    state.authMode = "register";
    navigate("auth");
  });

  nav.querySelector("#logout-btn")?.addEventListener("click", async () => {
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
    } catch {
      // ignore
    }
    setStoredToken(null);
    state.user = null;
    showToast("Anda telah logout.", "info");
    navigate("catalog");
  });
}

async function renderView() {
  const root = document.getElementById("app-root");
  renderNavbar();

  if (state.route === "auth") {
    renderAuthView(root, {
      mode: state.authMode,
      onSwitchMode: (nextMode) => {
        state.authMode = nextMode;
        renderView();
      },
      onSuccess: (user) => {
        state.user = user;
        navigate(user.RoleID === 1 ? "dashboard" : "catalog");
      },
    });
    return;
  }

  if (state.route === "my-bookings") {
    if (!state.user) {
      state.authMode = "login";
      navigate("auth");
      return;
    }
    await renderCustomerView(root, {
      user: state.user,
      onNavigate: (r) => navigate(r),
      onUserUpdated: (updated) => {
        state.user = updated;
        renderNavbar();
      },
    });
    return;
  }

  if (state.route === "dashboard") {
    if (!state.user || state.user.RoleID !== 1) {
      showToast("Halaman Dashboard hanya untuk Admin.", "warning");
      navigate("catalog");
      return;
    }
    await renderDashboardView(root, {
      onNavigateAdminTab: (tab) => {
        state.adminTab = tab;
        navigate("admin");
      },
    });
    return;
  }

  if (state.route === "admin") {
    if (!state.user || state.user.RoleID !== 1) {
      showToast("Halaman Manajemen hanya untuk Admin.", "warning");
      navigate("catalog");
      return;
    }
    await renderAdminView(root, { initialTab: state.adminTab });
    return;
  }

  await renderCatalogView(root, {
    user: state.user,
    onRequireLogin: () => {
      state.authMode = "login";
      navigate("auth");
    },
    onNavigate: (r) => navigate(r),
  });
}

function navigate(route) {
  state.route = route;
  renderView();
}

async function bootstrap() {
  try {
    state.user = await apiRequest("/api/auth/me");
  } catch {
    setStoredToken(null);
    state.user = null;
  }
  await renderView();
}

bootstrap();
