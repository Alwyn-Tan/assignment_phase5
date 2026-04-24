(function initCheckoutSuccessPage(global) {
  const authUi = global.authUi;
  const utils = global.clientUtils;
  if (!authUi) {
    throw new Error("auth-ui.js must be loaded before checkout-success.js");
  }
  if (!utils) {
    throw new Error("client-utils.js must be loaded before checkout-success.js");
  }

  const statusEl = document.getElementById("checkout-success-status");
  const summaryEl = document.getElementById("checkout-success-summary");
  const { sanitizeDisplayText, toStrictPositiveInt } = utils;

  function setStatus(message, type = "info") {
    statusEl.textContent = message;
    statusEl.className = `auth-status ${type}`;
  }

  function formatMoney(value) {
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount < 0) {
      return "$0.00";
    }
    return `$${amount.toFixed(2)}`;
  }

  function getSessionId() {
    const params = new URLSearchParams(window.location.search);
    return params.get("session_id") || "";
  }

  function renderOrder(order) {
    summaryEl.innerHTML = "";

    const card = document.createElement("article");
    card.className = "order-card";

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
    meta.textContent = `Payment: ${sanitizeDisplayText(order.payment_status, 40) || "pending"} | Total: ${formatMoney(order.total_amount)}`;

    const list = document.createElement("div");
    list.className = "order-items-list";
    for (const item of Array.isArray(order.items) ? order.items : []) {
      const line = document.createElement("div");
      line.className = "order-item-line";
      const pid = toStrictPositiveInt(item.pid) || 0;
      const qty = toStrictPositiveInt(item.quantity) || 0;
      line.textContent = `${sanitizeDisplayText(item.product_name, 120) || `Product #${pid}`} (#${pid}) x ${qty}`;
      list.appendChild(line);
    }

    card.append(head, meta, list);
    summaryEl.appendChild(card);
  }

  async function pollOrder() {
    const sessionId = getSessionId();
    if (!sessionId) {
      setStatus("Stripe session id is missing from the success URL.", "error");
      return;
    }

    setStatus("Waiting for webhook confirmation...", "info");

    for (let attempt = 0; attempt < 6; attempt += 1) {
      try {
        const order = await authUi.requestJson(
          `/api/checkout/session-status?session_id=${encodeURIComponent(sessionId)}`
        );
        renderOrder(order);

        if (order.status === "paid") {
          setStatus("Payment confirmed. Your order has been finalized.", "success");
          return;
        }

        if (order.status === "payment_failed" || order.status === "payment_expired") {
          setStatus(`Checkout finished with status: ${order.status}.`, "error");
          return;
        }

        setStatus("Checkout created. Waiting for the Stripe webhook to mark it paid...", "info");
      } catch (err) {
        setStatus(err.message, "error");
        return;
      }

      await new Promise((resolve) => {
        window.setTimeout(resolve, 2000);
      });
    }

    setStatus("Order created, but final webhook confirmation is still pending. Refresh this page or check your account orders shortly.", "info");
  }

  pollOrder();
})(window);
