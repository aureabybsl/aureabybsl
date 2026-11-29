import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const MONNIFY_BASE_URL = "https://sandbox.monnify.com";
const MONNIFY_CONTRACT_CODE = "8034376308";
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
    throw new Error("The payment provider could not be reached. Please try again.");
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
    return respond(401, { error: "Sign in before starting checkout." });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const apiKey = Deno.env.get("MONNIFY_API_KEY");
  const secretKey = Deno.env.get("MONNIFY_SECRET_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !apiKey || !secretKey) {
    console.error("Payment function configuration is incomplete.");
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
    if (
      !body || typeof body !== "object" ||
      typeof body.idempotencyKey !== "string" ||
      !Array.isArray(body.items) ||
      body.items.length < 1 || body.items.length > 50 ||
      typeof body.returnUrl !== "string"
    ) {
      return respond(400, { error: "Checkout details are incomplete or invalid." });
    }
    let redirectUrl: URL;
    try {
      redirectUrl = new URL(body.returnUrl);
    } catch {
      return respond(400, { error: "The checkout return address is invalid." });
    }
    const requestOrigin = request.headers.get("origin");
    if (
      (requestOrigin && redirectUrl.origin !== requestOrigin) ||
      !redirectUrl.pathname.endsWith("/checkout.html")
    ) {
      return respond(400, { error: "The checkout return address is not allowed." });
    }

    const details = body.details;
    if (!details || typeof details !== "object") {
      return respond(400, { error: "Customer and delivery details are required." });
    }
    const { data: order, error: orderError } = await userClient.rpc("create_pending_order_v2", {
      p_customer_name: details.name,
      p_customer_email: details.email,
      p_customer_phone: details.phone,
      p_delivery_address: details.address,
      p_delivery_city: details.city,
      p_delivery_region: details.region,
      p_delivery_postal_code: details.postalCode,
      p_delivery_country: details.country,
      p_delivery_method: details.deliveryMethod,
      p_items: body.items.map((item: Record<string, unknown>) => ({
        id: String(item.id ?? ""),
        size: item.size,
        quantity: item.quantity
      })),
      p_idempotency_key: body.idempotencyKey
    });
    if (orderError) {
      return respond(400, { error: orderError.message });
    }

    const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data: storedOrder, error: storedOrderError } = await serviceClient
      .from("orders")
      .select("id,order_number,payment_reference,total,currency,transaction_reference,checkout_url,payment_status")
      .eq("id", order.id)
      .eq("customer_id", userData.user.id)
      .single();
    if (storedOrderError || !storedOrder) {
      console.error("Could not load the newly created payment order.");
      return respond(500, { error: "The order was created, but checkout could not be prepared. Retry checkout." });
    }

    if (storedOrder.payment_status !== "PENDING") {
      return respond(409, {
        error: `This order cannot start a payment because its status is ${storedOrder.payment_status}.`,
        orderNumber: storedOrder.order_number
      });
    }
    if (storedOrder.checkout_url) {
      return respond(200, {
        orderNumber: storedOrder.order_number,
        paymentReference: storedOrder.payment_reference,
        checkoutUrl: storedOrder.checkout_url
      });
    }

    const { data: claimed, error: claimError } = await serviceClient.rpc(
      "claim_monnify_initialization",
      { p_order_id: storedOrder.id }
    );
    if (claimError) {
      console.error("Could not claim Monnify initialization.", claimError.message);
      return respond(500, { error: "Checkout is temporarily unavailable. Please retry." });
    }
    if (!claimed) {
      return respond(409, {
        error: "Payment checkout is already being prepared. Please wait a moment and retry.",
        orderNumber: storedOrder.order_number
      });
    }

    let providerInitialized = false;
    try {
      const token = await getMonnifyToken(apiKey, secretKey);
      redirectUrl.search = "";
      redirectUrl.searchParams.set("payment", "return");
      redirectUrl.searchParams.set("order", storedOrder.order_number);
      const monnifyResponse = await fetch(
        `${MONNIFY_BASE_URL}/api/v1/merchant/transactions/init-transaction`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            amount: Number(storedOrder.total),
            customerName: details.name.trim(),
            customerEmail: details.email.trim(),
            paymentReference: storedOrder.payment_reference,
            paymentDescription: `AUREA BY BSL order ${storedOrder.order_number}`,
            currencyCode: storedOrder.currency,
            contractCode: MONNIFY_CONTRACT_CODE,
            redirectUrl: redirectUrl.toString()
          })
        }
      );
      const result = await monnifyResponse.json().catch(() => null);
      const responseBody = result?.responseBody;
      const checkoutUrl = responseBody?.checkoutUrl;
      const transactionReference = responseBody?.transactionReference;
      if (
        !monnifyResponse.ok ||
        result?.requestSuccessful !== true ||
        typeof checkoutUrl !== "string" ||
        typeof transactionReference !== "string"
      ) {
        console.error("Monnify transaction initialization failed.", monnifyResponse.status);
        throw new Error("Monnify could not initialize this payment. Please retry.");
      }
      providerInitialized = true;

      const { data: saved, error: saveError } = await serviceClient.rpc(
        "save_monnify_checkout",
        {
          p_order_id: storedOrder.id,
          p_payment_reference: storedOrder.payment_reference,
          p_transaction_reference: transactionReference,
          p_checkout_url: checkoutUrl
        }
      );
      if (saveError || !saved) {
        console.error("Could not save the Monnify checkout reference.", saveError?.message);
        throw new Error("The payment session could not be saved. Please contact support before retrying.");
      }

      return respond(200, {
        orderNumber: storedOrder.order_number,
        paymentReference: storedOrder.payment_reference,
        checkoutUrl
      });
    } catch (error) {
      if (!providerInitialized) {
        await serviceClient.rpc("release_monnify_initialization", {
          p_order_id: storedOrder.id
        });
      }
      throw error;
    }
  } catch (error) {
    console.error("Could not create Monnify payment.", error instanceof Error ? error.message : "Unknown error");
    return respond(502, {
      error: error instanceof Error ? error.message : "Could not start payment checkout."
    });
  }
});
