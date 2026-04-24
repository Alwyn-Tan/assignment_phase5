(function initChangePasswordPage(global) {
  const authUi = global.authUi;
  const utils = global.clientUtils;
  if (!authUi) {
    throw new Error("auth-ui.js must be loaded before change-password.js");
  }
  if (!utils) {
    throw new Error("client-utils.js must be loaded before change-password.js");
  }

  const form = document.getElementById("change-password-form");
  const statusEl = document.getElementById("auth-status");
  const currentPasswordInput = document.getElementById("current-password");
  const newPasswordInput = document.getElementById("new-password");
  const confirmPasswordInput = document.getElementById("confirm-password");
  const csrfInput = document.getElementById("change-password-csrf-token");
  const recentOrdersStatusEl = document.getElementById("recent-orders-status");
  const recentOrdersListEl = document.getElementById("recent-orders-list");
  const { sanitizeDisplayText, toStrictPositiveInt } = utils;

  function setStatus(message, type = "info") {
    statusEl.textContent = message;
    statusEl.className = `auth-status ${type}`;
  }

  function setRecentOrdersStatus(message, type = "info") {
    recentOrdersStatusEl.textContent = message;
    recentOrdersStatusEl.className = `auth-status ${type}`;
  }

  function formatMoney(value) {
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount < 0) {
      return "$0.00";
    }
    return `$${amount.toFixed(2)}`;
  }

  function createOrderCard(order) {
    const article = document.createElement("article");
    article.className = "order-card";

    const head = document.createElement("div");
    head.className = "order-card-head";

    const title = document.createElement("h3");
    title.textContent = `Order #${toStrictPositiveInt(order.order_id) || "-"}`;

    const status = document.createElement("span");
    const statusName = sanitizeDisplayText(order.status, 40).toLowerCase();
    status.className = `status-pill ${statusName}`;
    status.textContent = statusName || "unknown";

    head.append(title, status);

    const meta = document.createElement("p");
    meta.className = "order-meta";
    const paymentStatus = sanitizeDisplayText(order.payment_status, 40) || "pending";
    const createdAt = sanitizeDisplayText(order.created_at, 40) || "-";
    meta.textContent = `Created: ${createdAt} | Payment: ${paymentStatus} | Total: ${formatMoney(order.total_amount)}`;

    const list = document.createElement("div");
    list.className = "order-items-list";
    const items = Array.isArray(order.items) ? order.items : [];
    for (const item of items) {
      const line = document.createElement("div");
      line.className = "order-item-line";
      const pid = toStrictPositiveInt(item.pid) || 0;
      const qty = toStrictPositiveInt(item.quantity) || 0;
      const name = sanitizeDisplayText(item.product_name, 120) || `Product #${pid}`;
      line.textContent = `${name} (#${pid}) x ${qty} | ${formatMoney(item.unit_price)} each`;
      list.appendChild(line);
    }

    article.append(head, meta, list);
    return article;
  }

  async function loadRecentOrders() {
    setRecentOrdersStatus("Loading recent orders...", "info");

    try {
      const orders = await authUi.requestJson("/api/orders/recent");
      recentOrdersListEl.innerHTML = "";

      if (!Array.isArray(orders) || !orders.length) {
        const empty = document.createElement("div");
        empty.className = "orders-empty";
        empty.textContent = "No orders yet. Complete a Stripe checkout to see your recent purchases here.";
        recentOrdersListEl.appendChild(empty);
        setRecentOrdersStatus("No recent orders yet.", "info");
        return;
      }

      for (const order of orders) {
        recentOrdersListEl.appendChild(createOrderCard(order));
      }
      setRecentOrdersStatus("Recent orders loaded.", "success");
    } catch (err) {
      setRecentOrdersStatus(err.message, "error");
    }
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    setStatus("Updating password...", "info");

    try {
      const payload = await authUi.requestJson("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          current_password: currentPasswordInput.value,
          new_password: newPasswordInput.value,
          confirm_password: confirmPasswordInput.value,
          csrf_token: csrfInput.value,
        }),
      });
      window.location.href = payload.redirectTo || "/login";
    } catch (err) {
      setStatus(err.message, "error");
    }
  });

  loadRecentOrders();
})(window);
