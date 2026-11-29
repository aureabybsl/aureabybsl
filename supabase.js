(() => {
  const config = Object.freeze({
    url: "https://cwjlbzxkniyxngruijde.supabase.co",
    publishableKey: "sb_publishable_oChqKhiOE68fm3k1vi4XEQ_L_dRsAI9"
  });

  const configured = Boolean(
    config.url &&
    config.publishableKey &&
    !config.url.includes("YOUR_PROJECT_REF") &&
    !config.publishableKey.includes("YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY")
  );
  let client = null;
  let error = null;

  if (configured) {
    if (!window.supabase?.createClient) {
      error = "The official Supabase JavaScript client did not load.";
    } else {
      try {
        client = window.supabase.createClient(
          config.url,
          config.publishableKey,
          {
            auth: {
              persistSession: true,
              autoRefreshToken: true,
              detectSessionInUrl: true,
              storage: window.sessionStorage
            }
          }
        );
      } catch (clientError) {
        error = clientError.message;
      }
    }
  }

  window.AureaSupabase = Object.freeze({
    config,
    client,
    configured: Boolean(client),
    error: error || (
      configured
        ? null
        : "Add your Supabase project URL and publishable/anon key in supabase.js."
    )
  });
})();
