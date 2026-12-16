# Plans and Paddle billing

## Plans

| | Free | Pro | Business |
|---|---|---|---|
| Price | 0 USD | 50 USD/month or 500 USD/year | 120 USD/month or 1,200 USD/year |
| Open sites | 1 | 5 | Unlimited |
| Active workers | 10 | 100 | Unlimited |
| Attendance | ✓ | ✓ | ✓ |
| Wages and payments | | ✓ | ✓ |
| Site expenses and materials | | ✓ | ✓ |
| Reports | | ✓ | ✓ |
| Data exports (CSV) | | | ✓ |
| Multiple supervisors | | | ✓ (not built yet: the app has one login per company today) |

Limits live in two places that must agree: `lib/plans.ts` (UI) and `v12_billing.sql` (`plan_limit`, `plan_has_feature`).

## How enforcement works

The app writes to Supabase straight from the browser, so the limits are enforced in Postgres by
`BEFORE INSERT OR UPDATE` triggers on `sites`, `employees`, `attendance`, `payments`, `expenses`,
`materials` and `material_transactions`. A refused write raises SQLSTATE `P0001` with hint
`plan_limit:<kind>:<plan>`; `lib/limits.ts` turns that into the "limit reached → Upgrade" dialog.

* Counted: sites that are not `completed`, employees that are `active`.
* Over the limit (downgrade, failed payment, pilot ended): the oldest N sites/workers stay
  writable, the rest are read-only. Closing a site or deactivating a worker is always allowed.
* Features not in the plan: existing rows stay visible, new rows and edits are refused.
* Deletes are never blocked, and nothing is ever deleted by billing.
* Reports and CSV exports are computed in the browser from data the user can already read, so
  those two are gated in the UI only.

Effective plan (`effective_plan()`) = best of: active/trialing Paddle subscription, unexpired
pilot (Pro), unexpired complimentary plan. `past_due`, `paused` and `canceled` count as Free.

## Billing state

`company_billing` (one row per company = owner user). Users can read their own row; only the
service role writes it (webhook and `/api/billing/*`).

## Pilot

```sql
-- enrol (max 5 companies, 4 weeks)
select admin_start_pilot((select id from auth.users where email = 'owner@example.com'));
```

When `pilot_ends_at` passes the company is on Free automatically unless it subscribed. Pilot
companies get the founding discount automatically when they check out Pro.

## Existing accounts

The migration gives every account that already has sites or workers a complimentary Business
plan with no end date (`comp_plan`), because the site promised "free during early access".
To end it for an account:

```sql
update company_billing set comp_ends_at = '2027-03-31' where user_id = '...';
```

## Setup (sandbox first)

1. Run `v12_billing.sql` in the Supabase SQL editor.
2. In Paddle **sandbox**: Developer tools → Authentication → create an API key (permissions:
   products, prices, discounts, customers, transactions, subscriptions, customer portal sessions)
   and a client-side token.
3. Create the catalogue:
   ```
   PADDLE_ENV=sandbox PADDLE_API_KEY=... node scripts/paddle-setup.mjs --founding-percent 30
   ```
   Leave out `--founding-percent` until the discount is decided; re-run with it later.
4. Paddle → Developer tools → Notifications → new destination
   `https://<your-domain>/api/paddle/webhook`, events `subscription.created`,
   `subscription.updated`, `subscription.canceled`, `subscription.past_due` (also fine to add
   `subscription.activated`, `.paused`, `.resumed`, `.trialing`). Copy its secret key.
5. Paddle → Checkout → Checkout settings → **Default payment link**: `https://<your-domain>/upgrade`.
6. Set the environment variables below in `.env.local` and in Vercel.
7. Test with Paddle's test card `4242 4242 4242 4242`, any future expiry, any CVC.

### Environment variables

| Name | Where | Value |
|---|---|---|
| `PADDLE_ENV` | server | `sandbox` or `production` |
| `NEXT_PUBLIC_PADDLE_ENV` | browser | same as above |
| `PADDLE_API_KEY` | server, secret | API key for that environment |
| `PADDLE_WEBHOOK_SECRET` | server, secret | notification destination secret |
| `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN` | browser | client-side token |
| `NEXT_PUBLIC_PADDLE_PRICE_PRO_MONTHLY` / `_PRO_YEARLY` / `_BUSINESS_MONTHLY` / `_BUSINESS_YEARLY` | both | from the setup script |
| `PADDLE_FOUNDING_DISCOUNT_ID_MONTHLY` / `_YEARLY` | server | from the setup script (optional) |
| `NEXT_PUBLIC_FOUNDING_OFFER_LABEL` | browser | e.g. `30% off` (optional; shown on /pricing and /upgrade) |
| `SUPABASE_SERVICE_ROLE_KEY` | server, secret | already used by account deletion |

### Going live

Paddle live needs domain approval for fieldmetrik.com: `/pricing`, `/terms`, `/privacy` and
`/refund` are public and linked in the footer. Once approved, create a live API key, client
token and notification destination, run the setup script with `PADDLE_ENV=production`, and
swap the environment variables in Vercel. No code changes.
