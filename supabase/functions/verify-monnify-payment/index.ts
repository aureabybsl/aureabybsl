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

async function getMonnifyToken(apiKey: string, secretKey: string) {
  const credentials = btoa(`${apiKey}:${secretKey}`);
  const response = await fetch(`${MONNIFY_BASE_URL}/api/v1/auth/login`, {
    method: "POST",
    headers: { Authorization: `Basic ${credentials}` }
  });
  const result = await response.json().catch(() => null);
  const token = result?.responseBody?.accessToken;
  if (!response.ok || result?.requestSuccessful !== true || !token) {
    console.error("Monnify authentication failed.", response.status);
    throw new Error("The payment provider could not be reached. Please retry verification.");
  }
  return String(token);
}

function normalizeStatus(value: unknown) {
  const status = String(value || "").toUpperCase();
  if (status === "PAID" || status === "SUCCESS" || status === "SUCCESSFUL") return "PAID";
  if (status === "PENDING" || status === "PROCESSING") return "PENDING";
  if (status === "FAILED" || status === "FAILURE") return "FAILED";
  if (status === "CANCELLED" || status === "CANCELED") return "CANCELLED";
  if (status === "EXPIRED") return "EXPIRED";
  return null;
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
    if (!response.ok) {
      console.error("Could not dispatch international order email.", response.status);
    }
  } catch (error) {
    console.error("Could not reach international email function.", error instanceof Error ? error.message : "Unknown error");
  }
}

Deno.serve(async request => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") return respond(405, { error: "Method not allowed." });

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return respond(401, { error: "Sign in to verify your order payment." });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const apiKey = Deno.env.get("MONNIFY_API_KEY");
  const secretKey = Deno.env.get("MONNIFY_SECRET_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !apiKey || !secretKey) {
    console.error("Payment verification configuration is incomplete.");
    return respond(500, { error: "Secure payment configuration is incomplete." });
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
    const { data: order, error: orderError } = await serviceClient
      .from("orders")
      .select("id,order_number,customer_id,total,currency,payment_reference,transaction_reference,payment_status,delivery_zone")
      .eq("order_number", body.orderNumber)
      .eq("customer_id", userData.user.id)
      .maybeSingle();
    if (orderError || !order) {
      return respond(404, { error: "That order was not found in your account." });
    }
    if (order.payment_status === "PAID") {
      if (order.delivery_zone === "international") {
        await dispatchInternationalEmail(
          supabaseUrl,
          serviceRoleKey,
          `international-product-paid:${order.id}`
        );
      }
      return respond(200, {
        orderNumber: order.order_number,
        paymentStatus: "PAID",
        transactionReference: order.transaction_reference
      });
    }
    if (!order.payment_reference || !order.transaction_reference) {
      return respond(409, { error: "This order does not have a Monnify transaction to verify." });
    }

    const token = await getMonnifyToken(apiKey, secretKey);
    const verifyResponse = await fetch(
      `${MONNIFY_BASE_URL}/api/v2/transactions/${encodeURIComponent(order.transaction_reference)}`,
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
      return respond(502, { error: "Monnify could not verify this transaction. Please retry." });
    }

    if (
      transaction.paymentReference !== order.payment_reference ||
      transaction.transactionReference !== order.transaction_reference
    ) {
      return respond(409, { error: "The verified transaction references do not match this order." });
    }
    const providerStatus = normalizeStatus(transaction.paymentStatus);
    if (!providerStatus) {
      console.error("Monnify returned an unsupported transaction status.");
      return respond(502, { error: "Monnify returned an unsupported payment status. Please retry later." });
    }

    const amount = Number(transaction.amountPaid);
    const amountMatches = Number.isFinite(amount) &&
      Math.round(amount * 100) === Math.round(Number(order.total) * 100);
    const currencyMatches =
      String(transaction.currency || "").toUpperCase() === String(order.currency).toUpperCase();
    const verifiedStatus = providerStatus === "PAID" && (!amountMatches || !currencyMatches)
      ? "FAILED"
      : providerStatus;
    const failureReason = verifiedStatus === "FAILED" && providerStatus === "PAID"
      ? "Verified payment amount or currency did not match the order."
      : providerStatus === "FAILED" || providerStatus === "CANCELLED" || providerStatus === "EXPIRED"
        ? `Monnify reported ${providerStatus.toLowerCase()}.`
        : null;

    const { data: paymentStatus, error: recordError } = await serviceClient.rpc(
      "record_monnify_verification",
      {
        p_order_id: order.id,
        p_payment_reference: order.payment_reference,
        p_transaction_reference: order.transaction_reference,
        p_payment_status: verifiedStatus,
        p_amount: Number.isFinite(amount) ? amount : null,
        p_currency: transaction.currency || "",
        p_failure_reason: failureReason
      }
    );
    if (recordError) {
      console.error("Could not record verified Monnify transaction.", recordError.message);
      return respond(500, { error: "The verified payment status could not be saved. Please contact support." });
    }

    if (order.delivery_zone === "international" && paymentStatus === "PAID") {
      await dispatchInternationalEmail(
        supabaseUrl,
        serviceRoleKey,
        `international-product-paid:${order.id}`
      );
    }

    return respond(200, {
      orderNumber: order.order_number,
      paymentStatus,
      transactionReference: order.transaction_reference
    });
  } catch (error) {
    console.error("Could not verify Monnify payment.", error instanceof Error ? error.message : "Unknown error");
    return respond(502, {
      error: error instanceof Error ? error.message : "Could not verify this payment."
    });
  }
});
