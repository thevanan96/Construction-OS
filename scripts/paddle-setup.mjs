#!/usr/bin/env node
/**
 * Creates FieldMetrik's Paddle Billing catalogue: Pro and Business products, each with a
 * monthly and a yearly USD price, and (optionally) the pilot founding discount on Pro.
 * Safe to re-run: existing products/prices tagged with custom_data.fieldmetrik are reused.
 *
 *   PADDLE_ENV=sandbox PADDLE_API_KEY=... node scripts/paddle-setup.mjs
 *   PADDLE_ENV=sandbox PADDLE_API_KEY=... node scripts/paddle-setup.mjs --founding-percent 30
 *
 * Prints the environment variables to copy into .env.local / Vercel.
 */

const env = process.env.PADDLE_ENV === 'production' ? 'production' : 'sandbox';
const base = env === 'production' ? 'https://api.paddle.com' : 'https://sandbox-api.paddle.com';
const apiKey = process.env.PADDLE_API_KEY;

if (!apiKey) {
    console.error('Set PADDLE_API_KEY (and PADDLE_ENV=production for live).');
    process.exit(1);
}

const args = process.argv.slice(2);
const foundingIndex = args.indexOf('--founding-percent');
const foundingPercent = foundingIndex >= 0 ? Number(args[foundingIndex + 1]) : null;
if (foundingPercent !== null && !(foundingPercent > 0 && foundingPercent < 100)) {
    console.error('--founding-percent must be a number between 0 and 100.');
    process.exit(1);
}

async function paddle(path, { method = 'GET', body } = {}) {
    const response = await fetch(`${base}${path}`, {
        method,
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
    });
    const json = await response.json();
    if (!response.ok) {
        throw new Error(`${method} ${path} → ${response.status}: ${JSON.stringify(json.error)}`);
    }
    return json;
}

async function listAll(path) {
    const items = [];
    let url = path;
    while (url) {
        const json = await paddle(url);
        items.push(...json.data);
        const next = json.meta?.pagination?.has_more ? json.meta.pagination.next : null;
        url = next ? next.replace(base, '') : null;
    }
    return items;
}

const PLANS = [
    {
        plan: 'pro',
        name: 'FieldMetrik Pro',
        description: 'Up to 5 sites and 100 workers. Attendance, wages and payments, site expenses and reports.',
        prices: { month: 5000, year: 50000 },
    },
    {
        plan: 'business',
        name: 'FieldMetrik Business',
        description: 'Unlimited sites and workers, multiple supervisors, data exports and reports.',
        prices: { month: 12000, year: 120000 },
    },
];

const products = await listAll('/products?status=active&per_page=200');
const prices = await listAll('/prices?status=active&per_page=200');
const output = {};

for (const def of PLANS) {
    let product = products.find(p => p.custom_data?.fieldmetrik === true && p.custom_data?.plan === def.plan);
    if (!product) {
        product = (await paddle('/products', {
            method: 'POST',
            body: {
                name: def.name,
                description: def.description,
                tax_category: 'saas',
                custom_data: { fieldmetrik: true, plan: def.plan },
            },
        })).data;
        console.log(`Created product ${def.name}: ${product.id}`);
    } else {
        console.log(`Using product ${def.name}: ${product.id}`);
    }

    for (const interval of ['month', 'year']) {
        const amount = String(def.prices[interval]);
        let price = prices.find(p =>
            p.product_id === product.id
            && p.billing_cycle?.interval === interval
            && p.billing_cycle?.frequency === 1
            && p.unit_price?.amount === amount
            && p.unit_price?.currency_code === 'USD');
        if (!price) {
            price = (await paddle('/prices', {
                method: 'POST',
                body: {
                    product_id: product.id,
                    description: `${def.name} ${interval === 'month' ? 'monthly' : 'yearly'}`,
                    name: interval === 'month' ? 'Monthly' : 'Yearly',
                    unit_price: { amount, currency_code: 'USD' },
                    billing_cycle: { interval, frequency: 1 },
                    quantity: { minimum: 1, maximum: 1 },
                    custom_data: { fieldmetrik: true, plan: def.plan, interval },
                },
            })).data;
            console.log(`  Created ${interval}ly price: ${price.id}`);
        } else {
            console.log(`  Using ${interval}ly price: ${price.id}`);
        }
        output[`NEXT_PUBLIC_PADDLE_PRICE_${def.plan.toUpperCase()}_${interval === 'month' ? 'MONTHLY' : 'YEARLY'}`] = price.id;
    }
}

if (foundingPercent !== null) {
    // "First year" means 12 monthly payments or 1 yearly payment, so it takes two discounts:
    // monthly applies to the first payment + 11 renewals; yearly applies once.
    const discounts = [
        {
            key: 'PADDLE_FOUNDING_DISCOUNT_ID_MONTHLY',
            priceId: output.NEXT_PUBLIC_PADDLE_PRICE_PRO_MONTHLY,
            description: `FieldMetrik founding offer: ${foundingPercent}% off Pro monthly for 12 months`,
            code: `FOUNDING${foundingPercent}M`,
            recur: true,
            maximum_recurring_intervals: 11,
        },
        {
            key: 'PADDLE_FOUNDING_DISCOUNT_ID_YEARLY',
            priceId: output.NEXT_PUBLIC_PADDLE_PRICE_PRO_YEARLY,
            description: `FieldMetrik founding offer: ${foundingPercent}% off Pro yearly for the first year`,
            code: `FOUNDING${foundingPercent}Y`,
            recur: false,
        },
    ];

    for (const def of discounts) {
        const discount = (await paddle('/discounts', {
            method: 'POST',
            body: {
                description: def.description,
                type: 'percentage',
                amount: String(foundingPercent),
                code: def.code,
                // Applied by the server only for pilot companies, not typed in at checkout.
                enabled_for_checkout: false,
                recur: def.recur,
                ...(def.recur ? { maximum_recurring_intervals: def.maximum_recurring_intervals } : {}),
                usage_limit: 5,
                restrict_to: [def.priceId],
                custom_data: { fieldmetrik: true, founding: true },
            },
        })).data;
        console.log(`Created discount ${def.code}: ${discount.id}`);
        output[def.key] = discount.id;
    }
    output.NEXT_PUBLIC_FOUNDING_OFFER_LABEL = `${foundingPercent}% off`;
}

console.log(`\n# Paddle ${env} — add these to .env.local and to Vercel`);
console.log(`PADDLE_ENV=${env}`);
console.log(`NEXT_PUBLIC_PADDLE_ENV=${env}`);
for (const [key, value] of Object.entries(output)) console.log(`${key}=${value}`);
