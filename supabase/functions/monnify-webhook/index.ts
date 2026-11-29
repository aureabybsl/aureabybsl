import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const MONNIFY_BASE_URL = "https://sandbox.monnify.com";
const MAX_BODY_BYTES = 131072;
const encoder = new TextEncoder();

function respond(status: number, message: string) {
  return new Response(message, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" }
  });
}

function toHex(bytes: Uint8Array) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

async function verifySignature(rawBody: string, signature: string, secretKey: string) {
  if (!/^[\da-f]{128}$/i.test(signature)) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secretKey),
    { name: "HMAC", hash: "SHA-512" },
    false,
    ["sign"]
  );
  const digest = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, encoder.encode(rawBody))
  );
  return constantTimeEqual(toHex(digest), signature.toLowerCase());
}

async function getMonnifyToken(apiKey: string, secretKey: string) {
  const response = await fetch(`${MONNIFY_BASE_URL}/api/v1/auth/login`, {
    method: "POST",
    headers: { Authorization: `Basic ${btoa(`${apiKey}:${secretKey}`)}` }
  });
  const result = await response.json().catch(() => null);
  const token = result?.responseBody?.accessToken;
  if (!response.ok || result?.requestSuccessful !== true || !token) {
    console.error("Monnify authentication failed.", response.status);
    throw new Error("Monnify authentication failed.");
  }
  return String(token);
}

async function dispatchInternationalEmail(
  supabaseUrl: string,
  serviceRoleKey: string,
  eventKey: string
) {
  if (!Deno.env.get("RESEND_API_KEY") || !Deno.env.get("EMAIL_FROM")) return;
  try {
    const response = await fetch(`${supabaseUrl}/functions/v1/send-international-email`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${serviceRoleKey}`,
        apikey: serviceRoleKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ eventKey })
    });
    if (!response.ok) console.error("Could not dispatch international order email.", response.status);
  } catch (error) {
    console.error("Could not reach international email function.", error instanceof Error ? error.message : "Unknown error");
  }
}

Deno.serve(async request => {
  if (request.method !== "POST") return respond(405, "Method not allowed.");

  const apiKey = Deno.env.get("MONNIFY_API_KEY");
  const secretKey = Deno.env.get("MONNIFY_SECRET_KEY");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!apiKey || !secretKey || !supabaseUrl || !serviceRoleKey) {
    console.error("Monnify webhook configuration is incomplete.");
    return respond(500, "Webhook configuration is incomplete.");
  }

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > MAX_BODY_BYTES) return respond(413, "Request body is too large.");

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return respond(400, "Could not read request body.");
  }
  if (encoder.encode(rawBody).byteLength > MAX_BODY_BYTES) {
    return respond(413, "Request body is too large.");
  }

  const signature = request.headers.get("monnify-signature")?.trim() || "";
  if (signature) {
    try {
      if (!await verifySignature(rawBody, signature, secretKey)) {
        return respond(401, "Invalid webhook signature.");
      }
    } catch {
      console.error("Could not validate Monnify webhook signature.");
      return respond(500, "Webhook validation failed.");
    }
  } else if (MONNIFY_BASE_URL === "https://sandbox.monnify.com") {
    console.warn("Unsigned sandbox notification received; transaction API verification is required.");
  } else {
    return respond(401, "Missing webhook signature.");
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return respond(400, "Invalid JSON payload.");
  }
  if (payload.eventType !== "SUCCESSFUL_TRANSACTION") {
    return respond(200, "Event ignored.");
  }

  const eventData = payload.eventData;
  if (!eventData || typeof eventData !== "object" || Array.isArray(eventData)) {
    return respond(400, "Invalid transaction event.");
  }
  const event = eventData as Record<string, unknown>;
  const paymentReference = event.paymentReference;
  const eventTransactionReference = event.transactionReference;
  if (
    typeof paymentReference !== "string" ||
    paymentReference.length < 1 ||
    paymentReference.length > 128 ||
    typeof eventTransactionReference !== "string" ||
    eventTransactionReference.length < 1 ||
    eventTransactionReference.length > 256
  ) {
    return respond(400, "Transaction references are missing or invalid.");
  }

  const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const orderFields = "id,order_number,total,currency,payment_reference,transaction_reference,payment_status,delivery_zone,shipping_fee,shipping_fee_currency,shipping_payment_reference,shipping_transaction_reference,shipping_payment_status";
  let isShippingPayment = false;
  let { data: order, error: orderError } = await serviceClient
    .from("orders")
    .select(orderFields)
    .eq("payment_reference", paymentReference)
    .maybeSingle();
  if (orderError) {
    console.error("Could not load the webhook order.");
    return respond(500, "Could not load order.");
  }
  if (!order) {
    const shippingOrder = await serviceClient.from("orders")
      .select(orderFields)
      .eq("shipping_payment_reference", paymentReference)
      .maybeSingle();
    if (shippingOrder.error) {
      console.error("Could not load the shipping webhook order.");
      return respond(500, "Could not load order.");
    }
    order = shippingOrder.data;
    isShippingPayment = Boolean(order);
  }
  if (!order) return respond(200, "Notification acknowledged.");
  const expectedPaymentReference = isShippingPayment
    ? order.shipping_payment_reference
    : order.payment_reference;
  const expectedTransactionReference = isShippingPayment
    ? order.shipping_transaction_reference
    : order.transaction_reference;
  if (
    !expectedTransactionReference ||
    expectedTransactionReference !== eventTransactionReference
  ) {
    return respond(200, "Notification acknowledged.");
  }
  if (
    (isShippingPayment && order.shipping_payment_status === "PAID") ||
    (!isShippingPayment && order.payment_status === "PAID")
  ) {
    return respond(200, "Notification already processed.");
  }

  try {
    const token = await getMonnifyToken(apiKey, secretKey);
    const verifyResponse = await fetch(
      `${MONNIFY_BASE_URL}/api/v2/transactions/${encodeURIComponent(expectedTransactionReference)}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const verifyResult = await verifyResponse.json().catch(() => null);
    const transaction = verifyResult?.responseBody;
    if (
      !verifyResponse.ok ||
      verifyResult?.requestSuccessful !== true ||
      !transaction
    ) {
      console.error("Monnify transaction verification failed.", verifyResponse.status);
      return respond(502, "Transaction verification failed.");
    }

    if (
      transaction.paymentReference !== expectedPaymentReference ||
      transaction.transactionReference !== expectedTransactionReference
    ) {
      console.error("Monnify returned transaction references that do not match the order.");
      return respond(409, "Transaction reference mismatch.");
    }
    if (String(transaction.paymentStatus || "").toUpperCase() !== "PAID") {
      if (String(transaction.paymentStatus || "").toUpperCase() === "PENDING") {
        return respond(503, "Transaction is not complete yet.");
      }
      return respond(200, "No successful payment to process.");
    }

    const amountPaid = Number(transaction.amountPaid);
    const currency = String(transaction.currency || "");
    if (!Number.isFinite(amountPaid)) {
      return respond(409, "Verified transaction amount is invalid.");
    }

    const { data: paymentStatus, error: recordError } = isShippingPayment
      ? await serviceClient.rpc("record_shipping_payment_verification", {
        p_order_id: order.id,
        p_payment_reference: order.shipping_payment_reference,
        p_transaction_reference: expectedTransactionReference,
        p_payment_status: "PAID",
        p_amount: amountPaid,
        p_currency: currency,
        p_failure_reason: null
      })
      : await serviceClient.rpc("record_monnify_verification", {
        p_order_id: order.id,
        p_payment_reference: order.payment_reference,
        p_transaction_reference: expectedTransactionReference,
        p_payment_status: "PAID",
        p_amount: amountPaid,
        p_currency: currency,
        p_failure_reason: null
      });
    if (recordError) {
      console.error("Could not record the verified Monnify payment.");
      return respond(500, "Could not record verified payment.");
    }

    if (!isShippingPayment && order.delivery_zone === "international" && paymentStatus === "PAID") {
      await dispatchInternationalEmail(
        supabaseUrl,
        serviceRoleKey,
        `international-product-paid:${order.id}`
      );
    }
    return respond(200, paymentStatus === "PAID"
      ? "Payment verified and recorded."
      : "Verified transaction did not match the order.");
  } catch {
    console.error("Monnify webhook processing failed.");
    return respond(502, "Webhook processing failed.");
  }
});
