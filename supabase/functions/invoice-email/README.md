# Invoice email (manual issue, no cron)

The invoice issuance transaction queues the document in `private.invoice_email_outbox`. Admin UI invokes this Edge Function after issuance or by manual retry. Only an authenticated active administrator can call it. The recipient is resolved from the issuing host's verified Auth address, never from request data. The email is a full commission summary, with a private dashboard link for viewing/printing the official MeetOutdoors record; it is not a fiscal invoice attachment.

Required Supabase Edge Function secrets:
- `RESEND_API_KEY`: restricted sending key from an authorized Resend account.
- `INVOICE_EMAIL_FROM`: actual verified sender, e.g. `MeetOutdoors <obracuni@verified-domain.example>` (example, not configured).

Set the secrets in Supabase Dashboard -> Edge Functions -> Secrets. Never expose them in React, GitHub, SQL source, or chat. No Auth SMTP/template changes. Sender domain must be verified with the email provider before real delivery. `status` checks presence of both secrets, not successful delivery. `test` sends a clearly labeled nonfinancial example to the signed-in administrator's confirmed Auth email or an explicitly entered test address, no invoice/commission rows. `send` uses immutable invoice details, database leases and a provider idempotency key. Provider acceptance is not inbox delivery confirmation. Retry a network-uncertain attempt within 23 hours; after that it requires human reconciliation. No jobs activated.
