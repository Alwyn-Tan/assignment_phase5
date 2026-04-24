const { ValidationError } = require("../errors/app-error");
const { ensureAllowedFields, toPositiveInt } = require("../validation");

const MAX_LINE_ITEMS = 50;
const MAX_QUANTITY = 999;

function normalizeQuantity(value) {
  const qty = toPositiveInt(value);
  if (!qty || qty > MAX_QUANTITY) {
    return null;
  }
  return qty;
}

function parseCheckoutPayload(body) {
  ensureAllowedFields(body, ["items"]);
  if (!Array.isArray(body.items) || !body.items.length) {
    throw new ValidationError("Your cart is empty.");
  }
  if (body.items.length > MAX_LINE_ITEMS) {
    throw new ValidationError("Too many line items in checkout.");
  }

  const merged = new Map();

  for (const item of body.items) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new ValidationError("Invalid checkout item.");
    }

    ensureAllowedFields(item, ["pid", "quantity"]);

    const pid = toPositiveInt(item.pid);
    const quantity = normalizeQuantity(item.quantity);
    if (!pid || !quantity) {
      throw new ValidationError("Each cart item needs a valid pid and quantity.");
    }

    const key = String(pid);
    const nextQty = (merged.get(key)?.quantity || 0) + quantity;
    if (nextQty > MAX_QUANTITY) {
      throw new ValidationError(`Quantity for product #${pid} is too large.`);
    }
    merged.set(key, { pid, quantity: nextQty });
  }

  return {
    items: Array.from(merged.values()).sort((a, b) => a.pid - b.pid),
  };
}

function parseCheckoutSessionStatusQuery(query) {
  const sessionId = typeof query.session_id === "string" ? query.session_id.trim() : "";
  if (!/^[A-Za-z0-9_]{8,255}$/.test(sessionId)) {
    throw new ValidationError("Invalid checkout session id.");
  }
  return { sessionId };
}

module.exports = {
  parseCheckoutPayload,
  parseCheckoutSessionStatusQuery,
};
