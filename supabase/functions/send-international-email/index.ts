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

function escapeHtml(value: unknown) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  })[character]!);
}

Deno.serve(async request => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") return respond(405, { error: "Method not allowed." });

  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const resendApiKey = Deno.env.get("RESEND_API_KEY");
  const emailFrom = Deno.env.get("EMAIL_FROM");
  if (!serviceRoleKey || !supabaseUrl) {
    console.error("International email function configuration is incomplete.");
    return respond(500, { error: "Email delivery is not configured." });
  }
  if (request.headers.get("Authorization") !== `Bearer ${serviceRoleKey}`) {
    return respond(401, { error: "This notification endpoint is for trusted server calls only." });
  }

  try {
    const body = await request.json();
    const eventKey = typeof body?.eventKey === "string" ? body.eventKey : "";
    if (!/^international-(product-paid|shipping-quote):[0-9a-f-]{36}$/i.test(eventKey)) {
      return respond(400, { error: "The notification event is invalid." });
    }
    if (!resendApiKey || !emailFrom) {
      return respond(503, { error: "RESEND_API_KEY and EMAIL_FROM must be configured to deliver email." });
    }

    const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data: job, error: claimError } = await serviceClient.rpc(
      "claim_email_notification",
      { p_event_key: eventKey }
    );
    if (claimError) {
      console.error("Could not claim international email notification.", claimError.message);
      return respond(500, { error: "The email notification could not be prepared." });
    }
    if (!job) return respond(200, { status: "already handled or not eligible" });

    const payload = job.payload && typeof job.payload === "object" ? job.payload : {};
    const orderNumber = String(payload.order_number || "");
    const customerName = String(payload.customer_name || "Customer");
    const isQuote = job.event_type === "international_shipping_quote";
    const subject = isQuote
      ? `International shipping quote for order ${orderNumber}`
      : `Product payment received for order ${orderNumber}`;
    const text = isQuote
      ? [
        `Hello ${customerName},`,
        `Your international shipping quote for order ${orderNumber} is ready.`,
        `Destination: ${payload.delivery_country}`,
        `Shipping fee: ${payload.shipping_fee} ${payload.shipping_fee_currency}`,
        payload.shipping_quote_message ? `Details: ${payload.shipping_quote_message}` : "",
        `Payment instructions: ${payload.shipping_payment_instructions}`,
        "You can also view the quote in your AUREA BY BSL customer account."
      ].filter(Boolean).join("\n\n")
      : [
        `Hello ${customerName},`,
        `Your product payment for order ${orderNumber} has been received.`,
        `Product payment: ${payload.product_payment_amount} ${payload.product_currency}`,
        `Destination: ${payload.delivery_country}`,
        "International delivery will be calculated separately. A shipping quote and payment instructions will follow.",
        "You can view order updates in your AUREA BY BSL customer account."
      ].join("\n\n");
    const html = text.split("\n\n")
      .map(paragraph => `<p>${escapeHtml(paragraph).replace(/\n/g, "<br>")}</p>`)
      .join("");

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Idempotency-Key": eventKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from: emailFrom,
        to: [job.recipient],
        subject,
        text,
        html
      })
    });
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      const message = String(result?.message || `Resend returned ${response.status}.`).slice(0, 1000);
      await serviceClient.from("email_notification_outbox")
        .update({ status: "failed", last_error: message, updated_at: new Date().toISOString() })
        .eq("event_key", eventKey);
      console.error("International email delivery failed.", response.status);
      return respond(502, { error: "Email delivery failed." });
    }

    const { error: updateError } = await serviceClient.from("email_notification_outbox")
      .update({ status: "sent", last_error: null, updated_at: new Date().toISOString() })
      .eq("event_key", eventKey);
    if (updateError) {
      console.error("Email was accepted, but its outbox status could not be saved.", updateError.message);
      return respond(500, { error: "Email was sent, but its delivery status could not be saved." });
    }
    return respond(200, { status: "sent" });
  } catch (error) {
    console.error("Could not deliver international email.", error instanceof Error ? error.message : "Unknown error");
    return respond(500, { error: "Could not deliver the email notification." });
  }
});
