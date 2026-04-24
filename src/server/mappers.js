const {
  maxCategoryNameLen,
  maxProductNameLen,
  maxDescriptionLen,
  maxDisplayNameLen,
  maxEmailLen,
} = require("./constants");
const { InternalServerError } = require("./errors/app-error");
const {
  toPositiveInt,
  toSafeOutputText,
  toSafeOriginalImagePath,
  toSafeThumbImagePath,
} = require("./validation");

function mapCategoryRow(row) {
  const catid = toPositiveInt(row?.catid);
  if (!catid) {
    return null;
  }
  return {
    catid,
    name: toSafeOutputText(row.name, maxCategoryNameLen),
  };
}

function mapProductRow(row) {
  const pid = toPositiveInt(row?.pid);
  const catid = toPositiveInt(row?.catid);
  if (!pid || !catid) {
    return null;
  }

  const priceNum = Number(row.price);
  const safePrice = Number.isFinite(priceNum) && priceNum >= 0
    ? Number(priceNum.toFixed(2))
    : 0;

  return {
    pid,
    catid,
    category_name: toSafeOutputText(row.category_name, maxCategoryNameLen),
    name: toSafeOutputText(row.name, maxProductNameLen),
    price: safePrice,
    description: toSafeOutputText(row.description, maxDescriptionLen),
    image_path: toSafeOriginalImagePath(row.image_path),
    thumb_path: toSafeThumbImagePath(row.thumb_path),
  };
}

function mapUserRow(row) {
  const userid = toPositiveInt(row?.userid);
  if (!userid) {
    return null;
  }

  return {
    userid,
    email: toSafeOutputText(row.email, maxEmailLen),
    display_name: toSafeOutputText(row.display_name, maxDisplayNameLen),
    is_admin: Number(row.is_admin) === 1,
  };
}

function centsToAmount(value) {
  const cents = Number(rowValueOrZero(value));
  if (!Number.isSafeInteger(cents) || cents < 0) {
    return 0;
  }
  return Number((cents / 100).toFixed(2));
}

function rowValueOrZero(value) {
  return value === undefined || value === null ? 0 : value;
}

function mapOrderRow(row) {
  const orderId = toPositiveInt(row?.order_id);
  const userid = toPositiveInt(row?.userid);
  if (!orderId || !userid) {
    return null;
  }

  const itemCount = Number(row.item_count);
  return {
    order_id: orderId,
    userid,
    user_email: toSafeOutputText(row.user_email, maxEmailLen),
    user_display_name: toSafeOutputText(row.user_display_name, maxDisplayNameLen),
    currency: toSafeOutputText(row.currency, 12).toLowerCase(),
    merchant_email: toSafeOutputText(row.merchant_email, maxEmailLen),
    status: toSafeOutputText(row.status, 40),
    payment_status: toSafeOutputText(row.stripe_payment_status, 40),
    stripe_checkout_session_id: toSafeOutputText(row.stripe_checkout_session_id, 255),
    stripe_payment_intent_id: toSafeOutputText(row.stripe_payment_intent_id, 255),
    stripe_event_id: toSafeOutputText(row.stripe_event_id, 255),
    customer_email: toSafeOutputText(row.customer_email, maxEmailLen),
    error_message: toSafeOutputText(row.error_message, 400),
    total_amount: centsToAmount(row.total_amount_cents),
    item_count: Number.isSafeInteger(itemCount) && itemCount > 0 ? itemCount : 0,
    created_at: toSafeOutputText(row.created_at, 40),
    updated_at: toSafeOutputText(row.updated_at, 40),
    paid_at: toSafeOutputText(row.paid_at, 40),
  };
}

function mapOrderItemRow(row) {
  const orderItemId = toPositiveInt(row?.order_item_id);
  const orderId = toPositiveInt(row?.order_id);
  const pid = toPositiveInt(row?.pid);
  const quantity = Number(row?.quantity);
  if (!orderItemId || !orderId || !pid || !Number.isSafeInteger(quantity) || quantity <= 0) {
    return null;
  }

  return {
    order_item_id: orderItemId,
    order_id: orderId,
    pid,
    product_name: toSafeOutputText(row.product_name, maxProductNameLen),
    quantity,
    unit_price: centsToAmount(row.unit_price_cents),
    line_total: centsToAmount(row.line_total_cents),
  };
}

function requireMapped(row, mapper) {
  const mapped = mapper(row);
  if (!mapped) {
    throw new InternalServerError("Internal data validation failed.");
  }
  return mapped;
}

module.exports = {
  mapCategoryRow,
  mapProductRow,
  mapUserRow,
  mapOrderRow,
  mapOrderItemRow,
  requireMapped,
};
