## Hi there 👋

<!--
**aureabybsl/aureabybsl** is a ✨ _special_ ✨ repository because its `README.md` (this file) appears on your GitHub profile.

Here are some ideas to get you started:

- 🔭 I’m currently working on ...
- 🌱 I’m currently learning ...
- 👯 I’m looking to collaborate on ...
- 🤔 I’m looking for help with ...
- 💬 Ask me about ...
- 📫 How to reach me: ...
- 😄 Pronouns: ...
- ⚡ Fun fact: ...
-->

## Customer and administrator messaging

The customer dashboard includes a private support inbox and a permanent
`AUREA-DIVA-########` customer reference. The admin dashboard can search by
reference, name, email or phone, reply, track unread messages, and archive or
restore conversations. Message access is enforced by Supabase RLS; dashboard
role checks are only for navigation and are not the security boundary.

Before deploying the updated website, run
`supabase/migrations/20261129120000_customer_admin_messaging.sql` once in the
existing project's Supabase SQL Editor. It safely backfills references for
existing profiles, preserves orders and accounts, and creates the messaging
tables, RPCs and policies. Do not rerun or replace the existing schema or
Monnify migrations. Check the SQL Editor result for errors before deploying the
updated customer/admin dashboard files.

Supabase Realtime is enabled for the messaging tables when the project's
`supabase_realtime` publication is available; both dashboards also refresh
every 15 seconds as a fallback. No email notification provider is currently
configured, so this feature uses authenticated dashboard notifications and
does not add email credentials or an external email service.

## Monnify sandbox checkout

The website uses the Monnify sandbox only (`https://sandbox.monnify.com`) and
keeps the API key and secret key in Supabase Edge Function secrets. Do not put
either credential in `supabase.js`, browser storage, or any frontend file.

### Configure and deploy

1. In Supabase **SQL Editor**, run `supabase-schema.sql` if the existing
   database has not been set up, then run `supabase-monnify-migration.sql`.
   The migration adds idempotent pending orders and prevents browser/admin
   updates to payment fields.
2. In Supabase **Project Settings → Edge Functions → Secrets**, add:
   - `MONNIFY_API_KEY` — your sandbox API key
   - `MONNIFY_SECRET_KEY` — your sandbox secret key

   The contract code `8034376308` and sandbox URL are set in the Edge Functions.
   Never paste credentials into source code or a command that may be retained
   in shell history.
3. Install the Supabase CLI, authenticate, link the existing project, then
   deploy both functions:

   ```sh
   supabase login
   supabase link --project-ref cwjlbzxkniyxngruijde
   supabase functions deploy create-monnify-payment
   supabase functions deploy verify-monnify-payment
   ```

4. Confirm the Monnify sandbox account is configured to allow the website's
   checkout return URL. The return URL is the existing `checkout.html` page;
   payment status is always fetched and validated server-side after return.

### Payment safeguards and sandbox checks

The database calculates product prices, stock, delivery charges, currency, and
totals. Each checkout request is idempotent for its signed-in customer. The
Edge Functions authenticate the user, initialize using the official Monnify
transaction API, and verify by Monnify transaction reference before recording
payment. Only the server-side verification function can update payment fields.
Admin users can change delivery status, but not payment status.

After deployment, exercise these cases with Monnify sandbox test data before
accepting orders:

- Successful payment: order changes from `PENDING` to `PAID` only after a
  server verification response with matching order/payment references, amount,
  and currency.
- Failed, pending, cancelled, and expired attempts: display the provider status
  and do not mark the order paid.
- Repeated checkout submission and repeated verification: reuse the same
  order/payment reference and never create or process a duplicate order.
- Invalid amount/currency or mismatched references: reject payment confirmation.
- Cancel checkout and return: show the current backend status and allow a
  pending order to be checked again.

The Supabase migration, Edge Function deployment, and sandbox credentials must
be configured in the project before these live sandbox flows can be exercised.

## Domestic delivery and international shipping

The delivery workflow uses a separate additive migration:

1. Apply `supabase/migrations/20261129121500_delivery_shipping.sql` in the
   existing Supabase SQL Editor after the Monnify migration. It adds
   zone-specific domestic fees, optional domestic free-delivery thresholds,
   shipping quote/payment fields, customer notifications and an email outbox.
   Review the SQL Editor result before deploying the matching application code.
2. In Admin → Company Settings, configure the Delta State fee and the fee for
   other Nigerian states. Leave either fee blank until it is configured; the
   server rejects domestic checkout for an unconfigured zone. Free delivery is
   disabled unless explicitly enabled with a minimum amount.
3. If enabling international shipping, add each supported destination country
   to the settings form. A customer's initial Monnify payment is for products
   only. Admins can send a separate shipping quote after that product payment
   is verified; the customer sees the quote, payment instructions and a
   separate secure shipping-payment action in their account.
4. Deploy the new functions in addition to the existing Monnify functions:

   ```sh
   supabase functions deploy issue-international-shipping-quote
   supabase functions deploy create-international-shipping-payment
   supabase functions deploy verify-international-shipping-payment
   supabase functions deploy send-international-email
   supabase functions deploy create-monnify-payment
   supabase functions deploy verify-monnify-payment
   supabase functions deploy monnify-webhook
   ```

   The existing `MONNIFY_API_KEY` and `MONNIFY_SECRET_KEY` secrets are reused.
   Email notifications are optional; to enable them, configure
   `RESEND_API_KEY` and `EMAIL_FROM` as Supabase Edge Function secrets. Use a
   sender address authorized by your email provider. No email credential is
   stored in the website or repository.

Domestic totals are calculated in the database from the product subtotal and
configured zone fee. International product totals exclude shipping; quote
amount, currency and payment status are independently validated by the server.
The customer dashboard polls order notifications as a fallback; the database
also adds the notification table to Supabase Realtime when that publication is
available.

Do not announce the feature as live until both migrations have succeeded and
the updated static files and Edge Functions have been deployed. Test one
domestic order in each fee zone, the free-delivery threshold, an unsupported
international country, and an international order through product payment,
admin quote, separate shipping payment, customer notification and refresh.

### Monnify webhook

Configure this HTTPS URL in Monnify as the successful transaction webhook:

```text
https://cwjlbzxkniyxngruijde.supabase.co/functions/v1/monnify-webhook
```

The function reuses the existing Monnify and Supabase server secrets. Signed
requests use Monnify's `monnify-signature` HMAC-SHA512 over the exact raw body.
Monnify sandbox notifications omit that signature, so the sandbox endpoint
accepts them only as triggers and independently verifies the stored transaction
with Monnify's authenticated transaction API before updating an order. Invalid
provided signatures are rejected.
