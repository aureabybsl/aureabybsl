import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const MONNIFY_BASE_URL = "https://sandbox.monnify.com";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json"
};

function respond(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function normalizeStatus(value: unknown) {
  const status = String(value || "").toUpperCase();
  if (["PAID", "SUCCESS", "SUCCESSFUL"].includes(status)) return "PAID";
  if (["PENDING", "PROCESSING"].includes(status)) return "PENDING";
  if (["FAILED", "FAILURE"].includes(status)) return "FAILED";
  if (["CANCELLED", "CANCELED"].includes(status)) return "CANCELLED";
  if (status === "EXPIRED") return "EXPIRED";
  return null;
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
    throw new Error("The payment provider could not be reached. Please retry verification.");
  }
  return String(token);
}

Deno.serve(async request => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") return respond(405, { error: "Method not allowed." });

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return respond(401, { error: "Sign in to verify the shipping payment." });
  }
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const apiKey = Deno.env.get("MONNIFY_API_KEY");
  const secretKey = Deno.env.get("MONNIFY_SECRET_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !apiKey || !secretKey) {
    console.error("Shipping payment verification configuration is incomplete.");
    return respond(500, { error: "Secure shipping payment verification is incomplete." });
  }

  try {
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData.user) {
      return respond(401, { error: "Your sign-in session is invalid. Sign in again." });
    }

    const body = await request.json();
    if (typeof body?.orderNumber !== "string" || body.orderNumber.length > 64) {
      return respond(400, { error: "A valid order number is required." });
    }
    const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data: order, error: orderError } = await serviceClient.from("orders")
      .select("id,order_number,customer_id,shipping_fee,shipping_fee_currency,shipping_payment_reference,shipping_transaction_reference,shipping_payment_status,shipping_status,delivery_zone,payment_status")
      .eq("order_number", body.orderNumber)
      .eq("customer_id", userData.user.id)
      .maybeSingle();
    if (orderError || !order) {
      return respond(404, { error: "That order was not found in your account." });
    }
    if (
      order.delivery_zone !== "international" ||
      order.payment_status !== "PAID"
    ) {
      return respond(409, { error: "This order is not awaiting an international shipping payment." });
    }
    if (order.shipping_payment_status === "PAID") {
      return respond(200, {
        orderNumber: order.order_number,
        shippingPaymentStatus: "PAID",
        transactionReference: order.shipping_transaction_reference
      });
    }
    if (order.shipping_status !== "QUOTE_SENT") {
      return respond(409, { error: "This order is not awaiting an international shipping payment." });
    }
    if (!order.shipping_payment_reference || !order.shipping_transaction_reference) {
      return respond(409, { error: "This order does not have a Monnify shipping transaction to verify." });
    }

    const token = await getMonnifyToken(apiKey, secretKey);
    const response = await fetch(
      `${MONNIFY_BASE_URL}/api/v2/transactions/${encodeURIComponent(order.shipping_transaction_reference)}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const result = await response.json().catch(() => null);
    const transaction = result?.responseBody;
    if (!response.ok || result?.requestSuccessful !== true || !transaction) {
      console.error("Monnify shipping transaction verification failed.", response.status);
      return respond(502, { error: "Monnify could not verify the shipping payment. Please retry." });
    }
    if (
      transaction.paymentReference !== order.shipping_payment_reference ||
      transaction.transactionReference !== order.shipping_transaction_reference
    ) {
      return respond(409, { error: "The shipping transaction references do not match this order." });
    }
    const providerStatus = normalizeStatus(transaction.paymentStatus);
    if (!providerStatus) {
      console.error("Monnify returned an unsupported shipping transaction status.");
      return respond(502, { error: "Monnify returned an unsupported payment status. Please retry later." });
    }
    const amount = Number(transaction.amountPaid);
    const amountMatches = Number.isFinite(amount) &&
      Math.round(amount * 100) === Math.round(Number(order.shipping_fee) * 100);
    const currencyMatches =
      String(transaction.currency || "").toUpperCase() ===
      String(order.shipping_fee_currency || "").toUpperCase();
    const verifiedStatus = providerStatus === "PAID" && (!amountMatches || !currencyMatches)
      ? "FAILED"
      : providerStatus;
    const failureReason = verifiedStatus === "FAILED" && providerStatus === "PAID"
      ? "Verified shipping amount or currency did not match the quote."
      : providerStatus === "FAILED" || providerStatus === "CANCELLED" || providerStatus === "EXPIRED"
        ? `Monnify reported ${providerStatus.toLowerCase()}.`
        : null;

    const { data: shippingPaymentStatus, error: recordError } = await serviceClient.rpc(
      "record_shipping_payment_verification",
      {
        p_order_id: order.id,
        p_payment_reference: order.shipping_payment_reference,
        p_transaction_reference: order.shipping_transaction_reference,
        p_payment_status: verifiedStatus,
        p_amount: Number.isFinite(amount) ? amount : null,
        p_currency: transaction.currency || "",
        p_failure_reason: failureReason
      }
    );
    if (recordError) {
      console.error("Could not record verified shipping payment.", recordError.message);
      return respond(500, { error: "The shipping payment status could not be saved. Please contact support." });
    }
    return respond(200, {
      orderNumber: order.order_number,
      shippingPaymentStatus,
      transactionReference: order.shipping_transaction_reference
    });
  } catch (error) {
    console.error("Could not verify Monnify shipping payment.", error instanceof Error ? error.message : "Unknown error");
    return respond(502, {
      error: error instanceof Error ? error.message : "Could not verify this shipping payment."
    });
  }
});
