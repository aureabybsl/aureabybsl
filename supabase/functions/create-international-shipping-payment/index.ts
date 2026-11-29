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
  const response = await fetch(`${MONNIFY_BASE_URL}/api/v1/auth/login`, {
    method: "POST",
    headers: { Authorization: `Basic ${btoa(`${apiKey}:${secretKey}`)}` }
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
    return respond(401, { error: "Sign in before paying the shipping quote." });
  }
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const apiKey = Deno.env.get("MONNIFY_API_KEY");
  const secretKey = Deno.env.get("MONNIFY_SECRET_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !apiKey || !secretKey) {
    console.error("Shipping payment configuration is incomplete.");
    return respond(500, { error: "Secure shipping payment configuration is incomplete." });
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
      typeof body?.orderNumber !== "string" ||
      body.orderNumber.length > 64 ||
      typeof body.returnUrl !== "string"
    ) {
      return respond(400, { error: "A valid shipping order and return address are required." });
    }
    let redirectUrl: URL;
    try {
      redirectUrl = new URL(body.returnUrl);
    } catch {
      return respond(400, { error: "The shipping payment return address is invalid." });
    }
    const requestOrigin = request.headers.get("origin");
    if (
      (requestOrigin && redirectUrl.origin !== requestOrigin) ||
      !redirectUrl.pathname.endsWith("/customer.html")
    ) {
      return respond(400, { error: "The shipping payment return address is not allowed." });
    }

    const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const orderQuery = () => serviceClient.from("orders")
      .select("id,order_number,customer_id,customer_name,customer_email,delivery_zone,shipping_fee,shipping_fee_currency,shipping_payment_reference,shipping_transaction_reference,shipping_checkout_url,shipping_status,shipping_payment_status,payment_status")
      .eq("order_number", body.orderNumber)
      .eq("customer_id", userData.user.id)
      .maybeSingle();
    let { data: order, error: orderError } = await orderQuery();
    if (orderError || !order) {
      return respond(404, { error: "That order was not found in your account." });
    }
    if (
      order.delivery_zone !== "international" ||
      order.payment_status !== "PAID" ||
      order.shipping_status !== "QUOTE_SENT" ||
      !order.shipping_fee ||
      order.shipping_payment_status === "PAID"
    ) {
      return respond(409, { error: "This order does not have an unpaid shipping quote." });
    }
    if (order.shipping_checkout_url && order.shipping_payment_status === "PENDING") {
      return respond(200, {
        orderNumber: order.order_number,
        paymentReference: order.shipping_payment_reference,
        checkoutUrl: order.shipping_checkout_url
      });
    }

    const { data: claimed, error: claimError } = await serviceClient.rpc(
      "claim_shipping_payment_initialization",
      { p_order_id: order.id }
    );
    if (claimError) {
      console.error("Could not claim shipping payment initialization.", claimError.message);
      return respond(500, { error: "Shipping payment is temporarily unavailable. Please retry." });
    }
    if (!claimed) {
      return respond(409, { error: "Shipping payment is already being prepared. Please wait and retry." });
    }

    ({ data: order, error: orderError } = await orderQuery());
    if (orderError || !order?.shipping_payment_reference) {
      await serviceClient.rpc("release_shipping_monnify_initialization", { p_order_id: order?.id });
      return respond(500, { error: "The shipping payment reference could not be loaded." });
    }

    let providerInitialized = false;
    try {
      const token = await getMonnifyToken(apiKey, secretKey);
      redirectUrl.search = "";
      redirectUrl.searchParams.set("shipping", "return");
      redirectUrl.searchParams.set("order", order.order_number);
      const response = await fetch(
        `${MONNIFY_BASE_URL}/api/v1/merchant/transactions/init-transaction`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            amount: Number(order.shipping_fee),
            customerName: order.customer_name,
            customerEmail: order.customer_email,
            paymentReference: order.shipping_payment_reference,
            paymentDescription: `AUREA BY BSL shipping for order ${order.order_number}`,
            currencyCode: order.shipping_fee_currency,
            contractCode: MONNIFY_CONTRACT_CODE,
            redirectUrl: redirectUrl.toString()
          })
        }
      );
      const result = await response.json().catch(() => null);
      const checkoutUrl = result?.responseBody?.checkoutUrl;
      const transactionReference = result?.responseBody?.transactionReference;
      if (
        !response.ok ||
        result?.requestSuccessful !== true ||
        typeof checkoutUrl !== "string" ||
        typeof transactionReference !== "string"
      ) {
        console.error("Monnify shipping transaction initialization failed.", response.status);
        throw new Error("Monnify could not initialize this shipping payment. Please retry.");
      }
      providerInitialized = true;

      const { data: saved, error: saveError } = await serviceClient.rpc(
        "save_shipping_monnify_checkout",
        {
          p_order_id: order.id,
          p_payment_reference: order.shipping_payment_reference,
          p_transaction_reference: transactionReference,
          p_checkout_url: checkoutUrl
        }
      );
      if (saveError || !saved) {
        console.error("Could not save the shipping payment checkout.", saveError?.message);
        throw new Error("The shipping payment session could not be saved. Please contact support before retrying.");
      }
      return respond(200, {
        orderNumber: order.order_number,
        paymentReference: order.shipping_payment_reference,
        checkoutUrl
      });
    } catch (error) {
      if (!providerInitialized) {
        await serviceClient.rpc("release_shipping_monnify_initialization", {
          p_order_id: order.id
        });
      }
      throw error;
    }
  } catch (error) {
    console.error("Could not create Monnify shipping payment.", error instanceof Error ? error.message : "Unknown error");
    return respond(502, {
      error: error instanceof Error ? error.message : "Could not create this shipping payment."
    });
  }
});
