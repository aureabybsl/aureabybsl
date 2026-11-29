import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json"
};

function respond(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

async function dispatchQuoteEmail(supabaseUrl: string, serviceRoleKey: string, orderId: string) {
  if (!Deno.env.get("RESEND_API_KEY") || !Deno.env.get("EMAIL_FROM")) return;
  try {
    const response = await fetch(`${supabaseUrl}/functions/v1/send-international-email`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${serviceRoleKey}`,
        apikey: serviceRoleKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ eventKey: `international-shipping-quote:${orderId}` })
    });
    if (!response.ok) console.error("Could not dispatch international quote email.", response.status);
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
    return respond(401, { error: "Sign in as an administrator to send shipping quotes." });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    console.error("Shipping quote function configuration is incomplete.");
    return respond(500, { error: "Secure shipping quote configuration is incomplete." });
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
      typeof body.orderId !== "string" ||
      !Number.isFinite(Number(body.amount)) ||
      typeof body.currency !== "string" ||
      typeof body.message !== "string" ||
      typeof body.instructions !== "string"
    ) {
      return respond(400, { error: "Shipping quote details are incomplete or invalid." });
    }
    const { data, error } = await userClient.rpc("issue_international_shipping_quote", {
      p_order_id: body.orderId,
      p_shipping_fee: Number(body.amount),
      p_currency: body.currency,
      p_message: body.message,
      p_payment_instructions: body.instructions
    });
    if (error) return respond(400, { error: error.message });

    await dispatchQuoteEmail(supabaseUrl, serviceRoleKey, body.orderId);
    return respond(200, data || { status: "quote sent" });
  } catch (error) {
    console.error("Could not issue international shipping quote.", error instanceof Error ? error.message : "Unknown error");
    return respond(500, { error: "Could not issue the shipping quote." });
  }
});
