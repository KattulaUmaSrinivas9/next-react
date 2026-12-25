# Retail Text-to-SQL Training Guide

This is a synthetic Walmart.com-style retail model for Text-to-SQL development. It is not Walmart's internal schema. The companion `walmart_training_schema.sql` contains only PostgreSQL DDL and table/column comments. It has no data inserts or data-generation SQL.

## Dataset context and date coverage

The runnable setup file creates the sample data. The trainer does not read or embed its insert statements or business rows. The following description gives the chatbot useful context about that data without including the generation logic.

- The setup creates 20,000 trend orders over the rolling year ending on the date the setup SQL is run. Order timestamps cover the start date through the current run date.
- The master test customer is `customer_id = 10000`, named `Trend Master` (`trend.master@example.test`), and has one trend order on each date in that window. The other trend orders rotate across 500 additional customers.
- Each trend order has one order item, one payment row, and one shipment row. These child rows share the order's date context; they are not independent sales events.
- Trend order items are distributed across 16 leaf subcategories. The catalog has 17 SKU variants because T-Shirts have two size variants. Parent-category assignments are additional classification links and must not be summed alongside leaf assignments.
- The category seed has four direct subcategories under each root: Home → Kitchen, Bath, Bedding, Storage and Organization; Electronics → Headphones, TVs, Computers, Cell Phones; Grocery → Coffee, Snacks, Beverages, Pantry; Apparel → T-Shirts, Jeans, Footwear, Activewear. There is also a deeper Home → Kitchen → Cookware path. Products are assigned to their most specific category as primary and to a parent category as non-primary.
- The setup also has 120 small illustrative weekly orders, from `2023-01-06` through `2025-04-18`, plus other older seed rows. Those fixed historical examples are separate from the 20,000 rolling-year trend orders. Do not describe the full order dataset as ending in 2025 or as covering only the older seed dates.
- Order generation is relative to `CURRENT_DATE`. The installed database's exact date limits depend on when the setup file was run. Query actual `orders.ordered_at` values for exact bounds.
- The inserted rows do not advance automatically each day. The date window moves only when the setup SQL is run again to generate a new dataset.
- Inventory is a current position snapshot, not a historical inventory movement series. The bulk trend data does not create review or return history.

Small-seed date examples: weekly orders run from `2023-01-06` through `2025-04-18`; customer creation dates run from `2023-11-18` through `2025-09-07`; review dates run from `2023-01-15` through `2025-03-02`; return examples fall between `2023-03-20` and `2025-02-10`; and the inventory snapshot uses `2026-01-10 08:00+00`. These are fixed seed examples and do not define the 20,000-order trend window. Small-seed shipment dates derive from their orders; some delivered seed shipments are four days after shipping. Bulk shipment dates derive from trend orders, with delivered examples five days after ordering.

## Table catalog

| Table | One row represents | Main reporting use and joins |
|---|---|---|
| `retail.customers` | One shopper account | Customer cohorts and order activity; key `customer_id`. |
| `retail.customer_addresses` | One saved customer address | Geography and shipping address; join by `customer_id`. |
| `retail.sellers` | One platform or marketplace seller | Group seller reports by `sellers.seller_name`; `order_items.seller_id` is the seller captured at purchase time. |
| `retail.categories` | One category node, including subcategories | Taxonomy; `parent_category_id` points to the immediate parent and is NULL for roots. |
| `retail.products` | One catalog product/listing | Label product reports with `products.product_name`; use `brand` for brand grouping. Current listing owner is `seller_id`. |
| `retail.product_variants` | One purchasable SKU/option | `variant_name` is the display label for the option; join to products by `product_id`. `price` is current price. |
| `retail.product_categories` | One product/category assignment | Many-to-many bridge; composite key `(product_id, category_id)`. `is_primary` marks the most specific preferred category. |
| `retail.warehouses` | One stock or fulfillment location | Warehouse geography and type. |
| `retail.inventory` | One SKU position at one warehouse | Composite key `(variant_id, warehouse_id)`. Available units = on hand − reserved. |
| `retail.carts` | One shopper or guest basket | Cart lifecycle; nullable `customer_id` is allowed for guest carts. |
| `retail.cart_items` | One variant and quantity in a cart | Join to carts and product variants. |
| `retail.orders` | One checkout | Main order date is `ordered_at`; one row per order. `total_amount` is an order-level checkout snapshot. |
| `retail.order_items` | One purchased SKU line | Join to order, variant, and seller. `line_total` is line-level item sales. |
| `retail.payments` | One payment attempt/state for an order | An order may have multiple payment rows. Do not count payment rows as orders. |
| `retail.shipments` | One shipment for an order | An order may have multiple shipments. Use shipment timestamps for fulfillment timing. |
| `retail.returns` | One return case | Return status, reason, and requested/resolved timestamps. |
| `retail.return_items` | One returned order line in a case | Join to returns and the original order item; refund amount is at returned-line grain. |
| `retail.reviews` | One customer review/rating | Review activity and published ratings; optional link to an order item. |
| `retail.promotions` | One discount offer | Offer configuration and validity period. |
| `retail.order_promotions` | One promotion applied to one order | Many-to-many bridge; composite key `(order_id, promotion_id)`. |

## Join map

Use the foreign keys and exact column types in the companion DDL as the source of truth. Key paths:

- Customers → orders → order_items → product_variants → products.
- Orders → payments, shipments, returns, and order_items. These are separate one-to-many children; joining several children before aggregation can multiply rows.
- Products ↔ categories through `product_categories`.
- Product variants ↔ warehouses through `inventory`.
- Orders ↔ promotions through `order_promotions`.
- Categories form a recursive parent/child tree through `parent_category_id`.
- Returns → return_items → order_items links a return to the purchased line.
- Reviews link to customers and products, and may also link to an order item.

The category hierarchy can be displayed with an immediate-parent self-join:

```sql
SELECT child.category_name AS category,
       parent.category_name AS parent_category
FROM retail.categories AS child
LEFT JOIN retail.categories AS parent
  ON parent.category_id = child.parent_category_id
ORDER BY parent.category_name NULLS FIRST, child.category_name;
```

Vector similarity finds candidate concepts, but it can miss a table needed to connect them. After retrieving candidate tables, expand through the stored foreign-key relationship graph and include the connecting tables before SQL generation. Use each relationship's exact join condition. Traverse the graph in either direction when finding a path.

## Metrics and aggregation rules

- **Order count:** `count(*)` from `orders` when only orders are joined. If order items or other child tables are joined, use `count(DISTINCT orders.order_id)` for order counts.
- **Order status default:** a general or total order count includes every order status. Exclude cancelled orders only when the question explicitly asks for non-cancelled, completed, or valid orders.
- **Average weekly orders:** first calculate `count(DISTINCT orders.order_id)` for each week and category, then average those weekly counts. Never average a constant one per order. If the question asks for each category, include zero-order weeks and categories by building a week/category grid and left joining the weekly counts.
- **Time-series wording:** when the user asks for values for every day, week, month, or year and expects a chart, return one measure per time bucket and subcategory. Each time bucket is a separate point and each subcategory is a separate line. Wording such as “average per week for every week” means show each week's count, not one monthly `AVG`; only collapse buckets when the user asks for one overall average per subcategory.
- **Time-series chart format:** use a date bucket such as `day_start`, `week_start`, `month_start`, or `year_start` as the x-axis, `subcategory` as `seriesBy`, and the numeric measure (such as `order_count`) as `valueKey`. Set the chart type to `auto` so the frontend selects a line chart from the temporal x-axis. For complete “each” results, build a time-bucket/subcategory grid and left join counts so missing periods are zero.
- **Item sales / product sales:** sum `order_items.line_total`. Join `orders` to filter order date or status. Exclude cancelled orders when the user asks for completed/valid sales.
- **Units sold:** sum `order_items.quantity`; quantity is a count of units on an order line.
- **Checkout sales:** sum `orders.total_amount` once per order. Do not sum it after joining unaggregated order items, payments, shipments, or returns; those joins can duplicate order totals.
- **Historical paid unit price:** `order_items.unit_price`. **Current catalog price:** `product_variants.price`.
- **Seller at purchase:** `order_items.seller_id`. `products.seller_id` is current listing ownership and can differ from historical line ownership.
- **Available inventory:** `quantity_on_hand - quantity_reserved`, at variant/warehouse grain. Sum across warehouses only for a network-wide question.
- **Category sales:** use `product_categories.is_primary = true` to classify each product once at its most specific category. Including parent and child assignments together can double count.
- **Visible review metrics:** filter `reviews.review_status = 'published'` when the question asks about customer-visible reviews. Join reviews to products by `product_id` and use `products.product_name` to label product-level review results.
- **Return cases:** use `returns.requested_at` for requests and `resolved_at` for resolution timing. An unresolved return has `resolved_at IS NULL`; do not treat a missing resolution timestamp as zero days.
- **Cart conversion rate:** divide converted carts by all carts in the same period; filter `carts.status = 'converted'` for the numerator.
- **Currency:** filter/group by `currency_code` or convert currencies before combining amounts. Seed values use USD.

## Date and trend rules

- Date/time fields are PostgreSQL `timestamptz`. Use the date field relevant to the question: `orders.ordered_at` for sales/orders, `customers.created_at` for signup cohorts, `shipments.shipped_at`/`delivered_at` for fulfillment, `reviews.created_at` for review activity, and `returns.requested_at`/`resolved_at` for return activity.
- For date limits, use half-open intervals: `timestamp >= start AND timestamp < end`. For an inclusive calendar end date, use the next date as the exclusive upper bound.
- For weekly, monthly, or yearly trends, group with `date_trunc('week'|'month'|'year', timestamp)`. PostgreSQL weeks start Monday.
- When a request asks for each dimension member (such as each subcategory), retain members with no matching fact rows by starting from the dimension and using `LEFT JOIN`. Keep date and status filters on the fact side in the join or in a pre-aggregated fact CTE so they do not remove zero rows.
- For average counts at a time grain, aggregate to one count per time bucket and dimension first, then average those bucket counts. A row-level `AVG(1)` is not an average order count. To include zero-count buckets, generate the calendar buckets and cross join them to the requested dimension members before left joining the counts.
- For a rolling last year through today, a typical predicate is `ordered_at >= CURRENT_DATE - INTERVAL '1 year' AND ordered_at < CURRENT_DATE + INTERVAL '1 day'`. Consider the database/session timezone when interpreting local calendar days because timestamps include timezone information.
- Trend orders are dense enough for daily, weekly, monthly, and yearly charts across their generated year. Other tables do not all have the same coverage: reviews and returns are only small seed samples, and inventory is a snapshot.

## Fixed values

Use the exact lowercase values below when filtering status/type fields. These match the DDL checks; `NULL` remains possible only where the DDL permits it.

| Field | Allowed values |
|---|---|
| `customers.account_status` | `active`, `inactive`, `blocked` |
| `sellers.seller_type` | `first_party`, `marketplace` |
| `sellers.status` | `active`, `paused`, `terminated` |
| `products.product_type` | `physical`, `digital`, `service` |
| `products.status` | `draft`, `active`, `inactive`, `discontinued` |
| `warehouses.warehouse_type` | `fulfillment`, `store`, `partner` |
| `carts.status` | `open`, `converted`, `abandoned` |
| `orders.order_status` | `pending`, `confirmed`, `processing`, `shipped`, `delivered`, `cancelled`, `partially_returned`, `returned` |
| `payments.payment_method` | `credit_card`, `debit_card`, `gift_card`, `paypal`, `wallet`, `other` |
| `payments.payment_status` | `pending`, `authorized`, `captured`, `failed`, `refunded`, `partially_refunded` |
| `shipments.shipment_status` | `label_created`, `in_transit`, `delivered`, `exception`, `cancelled` |
| `returns.return_status` | `requested`, `approved`, `received`, `rejected`, `refunded`, `closed` |
| `return_items.item_condition` | `unopened`, `opened`, `damaged`, `unknown`, or `NULL` |
| `reviews.rating` | Integer 1 through 5 |
| `reviews.review_status` | `pending`, `published`, `hidden`, `rejected` |
| `promotions.discount_type` | `percent`, `fixed_amount` |

Meaning reminders: account and seller statuses describe account availability; product status describes listing lifecycle; cart status distinguishes open, converted, and abandoned baskets; order status describes checkout/post-purchase lifecycle; payment status describes processing outcome; shipment status describes fulfillment progress; return status describes the return workflow; review status controls moderation/storefront visibility. `seller_type` distinguishes platform first-party from marketplace sellers, `product_type` identifies the offering kind, `warehouse_type` identifies a stock location role, `payment_method` identifies tender, and `discount_type` selects percentage versus fixed currency discount. `reviews.rating` is a 1–5 score with 5 highest. `return_items.item_condition` can be NULL.

Representative seeded values include `currency_code = 'USD'`, country code `'US'`, variant attributes such as `{"color":"blue","size":"M"}`, sellers `Walmart Retail`, `Northstar Home`, and `BrightPath Electronics`, and category slugs such as `home-kitchen`, `electronics`, and `grocery`. Seed statuses include active/inactive customers, active sellers and products, fulfillment/store warehouses, all three cart statuses, confirmed/shipped/delivered/cancelled orders, captured/failed payments, in-transit/delivered/cancelled shipments, and published reviews. The trend orders also include confirmed, shipped, delivered, and cancelled statuses.

## Date trend query patterns

Use half-open boundaries so adjacent ranges do not overlap. Replace the date literals with the user's requested start and end dates. In PostgreSQL, `date_trunc('week', ...)` uses Monday as the week start.

```sql
-- Weekly sales
SELECT date_trunc('week', ordered_at)::date AS week_start,
       count(*) AS order_count,
       sum(total_amount) AS order_sales
FROM retail.orders
WHERE ordered_at >= DATE '2025-01-01'
  AND ordered_at < DATE '2026-01-01'
  AND order_status <> 'cancelled'
GROUP BY 1
ORDER BY 1;

-- Monthly sales
SELECT date_trunc('month', ordered_at)::date AS month_start,
       count(*) AS order_count,
       sum(total_amount) AS order_sales
FROM retail.orders
WHERE ordered_at >= DATE '2025-01-01'
  AND ordered_at < DATE '2026-01-01'
  AND order_status <> 'cancelled'
GROUP BY 1
ORDER BY 1;

-- Yearly sales
SELECT date_trunc('year', ordered_at)::date AS year_start,
       count(*) AS order_count,
       sum(total_amount) AS order_sales
FROM retail.orders
WHERE ordered_at >= DATE '2023-01-01'
  AND ordered_at < DATE '2027-01-01'
  AND order_status <> 'cancelled'
GROUP BY 1
ORDER BY 1;
```

## Example: monthly checkout totals

`orders` has one row per checkout, so sum `orders.total_amount` once per order and count `orders.order_id` at that grain. Do not join unaggregated order items, payments, or shipments before summing checkout totals because child rows can duplicate an order amount.

```sql
SELECT date_trunc('month', o.ordered_at)::date AS month_start,
       count(o.order_id) AS order_count,
       sum(o.total_amount) AS checkout_sales
FROM retail.orders AS o
WHERE o.ordered_at >= DATE '2025-01-01'
  AND o.ordered_at < DATE '2026-01-01'
  AND o.order_status <> 'cancelled'
GROUP BY 1
ORDER BY 1;
```

## Example: Trend Master daily order count

`Trend Master` is the customer row in `retail.customers` with `customer_id = 10000` and email `trend.master@example.test`. To count this customer's daily trend orders, join `retail.customers.customer_id` to `retail.orders.customer_id` and group by `orders.ordered_at`. The one-order-per-date pattern belongs to this master customer; the other 20,000 trend orders are spread across the master and 500 additional customers.

```sql
SELECT date_trunc('day', o.ordered_at)::date AS order_day,
       count(o.order_id) AS order_count
FROM retail.customers AS c
JOIN retail.orders AS o ON o.customer_id = c.customer_id
WHERE c.customer_id = 10000
  AND o.ordered_at >= CURRENT_DATE - INTERVAL '1 year'
  AND o.ordered_at < CURRENT_DATE + INTERVAL '1 day'
GROUP BY 1
ORDER BY 1;
```

## Example: available inventory by warehouse and variant

Inventory is a position snapshot. Join `inventory.variant_id` to `product_variants.variant_id` and `inventory.warehouse_id` to `warehouses.warehouse_id`. Use `product_variants.variant_name` as the human-readable option label or `sku` as the unique stock identifier. Available units are `quantity_on_hand - quantity_reserved`; do not treat `updated_at` as a historical movement date.

```sql
SELECT w.city AS warehouse_city,
       v.variant_name,
       v.sku,
       sum(i.quantity_on_hand - i.quantity_reserved) AS available_units
FROM retail.inventory AS i
JOIN retail.warehouses AS w ON w.warehouse_id = i.warehouse_id
JOIN retail.product_variants AS v ON v.variant_id = i.variant_id
GROUP BY 1, 2, 3
ORDER BY 1, 2, 3;
```

## Example: unresolved return cases by customer

An unresolved return case has `returns.resolved_at IS NULL`. Join the case to its customer using `returns.customer_id`; use `return_id` to count cases, not return-item rows.

```sql
SELECT c.customer_id,
       c.first_name,
       c.last_name,
       count(r.return_id) AS unresolved_return_cases
FROM retail.returns AS r
JOIN retail.customers AS c ON c.customer_id = r.customer_id
WHERE r.resolved_at IS NULL
GROUP BY c.customer_id, c.first_name, c.last_name
ORDER BY unresolved_return_cases DESC;
```

## Example: published review scores by leaf category

For customer-visible ratings, filter `reviews.review_status = 'published'`. Join reviews to the product, then use the primary product-category assignment to group each product once by leaf category.

```sql
SELECT c.category_name,
       avg(r.rating) AS average_rating,
       count(DISTINCT r.review_id) AS review_count
FROM retail.reviews AS r
JOIN retail.products AS p ON p.product_id = r.product_id
JOIN retail.product_categories AS pc
  ON pc.product_id = p.product_id AND pc.is_primary = true
JOIN retail.categories AS c ON c.category_id = pc.category_id
WHERE r.review_status = 'published'
GROUP BY c.category_name
ORDER BY c.category_name;
```

## Example: refund amount by product

Refunds by product follow `returns → return_items → order_items → product_variants → products`. Sum `return_items.refund_amount` for refunded money; do not substitute the original `order_items.line_total`.

```sql
SELECT date_trunc('month', r.resolved_at)::date AS month_start,
       p.product_name,
       sum(ri.refund_amount) AS refunded_amount
FROM retail.returns AS r
JOIN retail.return_items AS ri ON ri.return_id = r.return_id
JOIN retail.order_items AS oi ON oi.order_item_id = ri.order_item_id
JOIN retail.product_variants AS v ON v.variant_id = oi.variant_id
JOIN retail.products AS p ON p.product_id = v.product_id
WHERE r.return_status = 'refunded'
  AND r.resolved_at IS NOT NULL
GROUP BY 1, 2
ORDER BY 1, 2;
```

## Example: realized promotion discounts

To trend realized discounts by promotion, join `orders → order_promotions → promotions`, group on `orders.ordered_at`, and sum `order_promotions.discount_amount`. This is the amount actually attributed to an order, not the configured value in `promotions.discount_value`.

```sql
SELECT date_trunc('month', o.ordered_at)::date AS month_start,
       p.promo_code,
       sum(op.discount_amount) AS realized_discount
FROM retail.orders AS o
JOIN retail.order_promotions AS op ON op.order_id = o.order_id
JOIN retail.promotions AS p ON p.promotion_id = op.promotion_id
GROUP BY 1, 2
ORDER BY 1, 2;
```

## Example: monthly subcategory item sales

```sql
SELECT date_trunc('month', o.ordered_at)::date AS month_start,
       c.category_name AS subcategory,
       count(DISTINCT o.order_id) AS orders,
       sum(oi.line_total) AS item_sales
FROM retail.orders AS o
JOIN retail.order_items AS oi ON oi.order_id = o.order_id
JOIN retail.product_variants AS v ON v.variant_id = oi.variant_id
JOIN retail.product_categories AS pc
  ON pc.product_id = v.product_id AND pc.is_primary = true
JOIN retail.categories AS c ON c.category_id = pc.category_id
WHERE o.ordered_at >= CURRENT_DATE - INTERVAL '1 year'
  AND o.ordered_at < CURRENT_DATE + INTERVAL '1 day'
  AND o.order_status <> 'cancelled'
GROUP BY 1, 2
ORDER BY 1, 2;
```

For a top-level category trend, recursively follow each primary leaf category's `parent_category_id` to its root, then group sales by that root. This handles the deeper `Home → Kitchen → Cookware` path; grouping only by the immediate parent would label Cookware as Kitchen instead of Home.

```sql
WITH RECURSIVE category_ancestors AS (
    SELECT category_id AS leaf_id,
           category_id AS ancestor_id,
           parent_category_id
    FROM retail.categories
    UNION ALL
    SELECT ca.leaf_id,
           parent.category_id AS ancestor_id,
           parent.parent_category_id
    FROM category_ancestors AS ca
    JOIN retail.categories AS parent
      ON parent.category_id = ca.parent_category_id
), root_for_leaf AS (
    SELECT leaf_id, ancestor_id AS root_category_id
    FROM category_ancestors
    WHERE parent_category_id IS NULL
)
SELECT date_trunc('month', o.ordered_at)::date AS month_start,
       root.category_name AS top_level_category,
       count(DISTINCT o.order_id) AS orders,
       sum(oi.line_total) AS item_sales
FROM retail.orders AS o
JOIN retail.order_items AS oi ON oi.order_id = o.order_id
JOIN retail.product_variants AS v ON v.variant_id = oi.variant_id
JOIN retail.product_categories AS pc
  ON pc.product_id = v.product_id AND pc.is_primary = true
JOIN root_for_leaf AS r ON r.leaf_id = pc.category_id
JOIN retail.categories AS root ON root.category_id = r.root_category_id
WHERE o.ordered_at >= CURRENT_DATE - INTERVAL '1 year'
  AND o.ordered_at < CURRENT_DATE + INTERVAL '1 day'
  AND o.order_status <> 'cancelled'
GROUP BY 1, 2
ORDER BY 1, 2;
```

## Example: monthly item sales by seller and subcategory

This multitable report uses order time and status from `orders`, line sales from `order_items`, purchase-time seller from `sellers`, and the primary leaf category from `product_categories` and `categories`. Keep order counts distinct because an order can contain several lines.

```sql
SELECT date_trunc('month', o.ordered_at)::date AS month_start,
       s.seller_name,
       c.category_name AS subcategory,
       count(DISTINCT o.order_id) AS order_count,
       sum(oi.line_total) AS item_sales
FROM retail.orders AS o
JOIN retail.order_items AS oi ON oi.order_id = o.order_id
JOIN retail.sellers AS s ON s.seller_id = oi.seller_id
JOIN retail.product_variants AS v ON v.variant_id = oi.variant_id
JOIN retail.products AS p ON p.product_id = v.product_id
JOIN retail.product_categories AS pc
  ON pc.product_id = p.product_id AND pc.is_primary = true
JOIN retail.categories AS c ON c.category_id = pc.category_id
WHERE o.ordered_at >= DATE '2025-01-01'
  AND o.ordered_at < DATE '2026-01-01'
  AND o.order_status <> 'cancelled'
GROUP BY 1, 2, 3
ORDER BY 1, 2, 3;
```

## Example: checkout totals and captured payments

Payments can have multiple rows per order, so aggregate captured payment amounts by `order_id` before joining them to orders. Use `orders.ordered_at` for order-month reporting, `orders.total_amount` for checkout sales, and `payments.amount` filtered to captured payments for captured payment totals.

```sql
WITH captured_by_order AS (
    SELECT order_id,
           sum(amount) AS captured_amount
    FROM retail.payments
    WHERE payment_status = 'captured'
    GROUP BY order_id
)
SELECT date_trunc('month', o.ordered_at)::date AS month_start,
       count(o.order_id) AS order_count,
       sum(o.total_amount) AS checkout_sales,
       sum(coalesce(c.captured_amount, 0)) AS captured_payment_amount
FROM retail.orders AS o
LEFT JOIN captured_by_order AS c ON c.order_id = o.order_id
WHERE o.ordered_at >= DATE '2025-01-01'
  AND o.ordered_at < DATE '2026-01-01'
  AND o.order_status <> 'cancelled'
GROUP BY 1
ORDER BY 1;
```

## Example: signup cohort and monthly order activity

Use `customers.created_at` to assign each customer to a signup cohort and `orders.ordered_at` to measure later activity. These are different dates and should not be interchanged. Require `orders.ordered_at >= customers.created_at` when counting orders placed after signup.

```sql
WITH customer_cohorts AS (
    SELECT customer_id,
           created_at,
           date_trunc('month', created_at)::date AS signup_month
    FROM retail.customers
    WHERE created_at >= DATE '2025-01-01'
      AND created_at < DATE '2026-01-01'
)
SELECT cc.signup_month,
       date_trunc('month', o.ordered_at)::date AS order_month,
       count(DISTINCT cc.customer_id) AS ordering_customers,
       count(DISTINCT o.order_id) AS orders
FROM customer_cohorts AS cc
JOIN retail.orders AS o ON o.customer_id = cc.customer_id
WHERE o.ordered_at >= DATE '2025-01-01'
  AND o.ordered_at < DATE '2026-01-01'
  AND o.ordered_at >= cc.created_at
  AND o.order_status <> 'cancelled'
GROUP BY 1, 2
ORDER BY 1, 2;
```

## Example: item return ratio by subcategory and order month

Compare returned units with sold units for orders placed in the same month. Join return items back to their original order line, use `orders.ordered_at` for both cohorts, and use the primary category assignment to avoid parent/leaf double counting. This is a returned-unit-to-sold-unit ratio, not a distinct-order return rate.

```sql
WITH sold AS (
    SELECT date_trunc('month', o.ordered_at)::date AS month_start,
           pc.category_id,
           sum(oi.quantity) AS units_sold
    FROM retail.orders AS o
    JOIN retail.order_items AS oi ON oi.order_id = o.order_id
    JOIN retail.product_variants AS v ON v.variant_id = oi.variant_id
    JOIN retail.products AS p ON p.product_id = v.product_id
    JOIN retail.product_categories AS pc
      ON pc.product_id = p.product_id AND pc.is_primary = true
    WHERE o.ordered_at >= DATE '2025-01-01'
      AND o.ordered_at < DATE '2026-01-01'
      AND o.order_status <> 'cancelled'
      AND o.order_status <> 'cancelled'
    GROUP BY 1, 2
), returned AS (
    SELECT date_trunc('month', o.ordered_at)::date AS month_start,
           pc.category_id,
           sum(ri.quantity) AS units_returned
    FROM retail.orders AS o
    JOIN retail.returns AS r ON r.order_id = o.order_id
    JOIN retail.return_items AS ri ON ri.return_id = r.return_id
    JOIN retail.order_items AS oi ON oi.order_item_id = ri.order_item_id
    JOIN retail.product_variants AS v ON v.variant_id = oi.variant_id
    JOIN retail.products AS p ON p.product_id = v.product_id
    JOIN retail.product_categories AS pc
      ON pc.product_id = p.product_id AND pc.is_primary = true
    WHERE o.ordered_at >= DATE '2025-01-01'
      AND o.ordered_at < DATE '2026-01-01'
    GROUP BY 1, 2
)
SELECT s.month_start,
       c.category_name AS subcategory,
       s.units_sold,
       coalesce(r.units_returned, 0) AS units_returned,
       coalesce(r.units_returned, 0)::numeric / nullif(s.units_sold, 0) AS returned_unit_ratio
FROM sold AS s
JOIN retail.categories AS c ON c.category_id = s.category_id
LEFT JOIN returned AS r
  ON r.month_start = s.month_start AND r.category_id = s.category_id
ORDER BY 1, 2;
```

## Example: year-over-year monthly checkout sales

Use the same calendar month across years for comparison. The half-open boundaries include all timestamps in 2024 and 2025 without overlapping years.

```sql
SELECT extract(month FROM ordered_at)::integer AS calendar_month,
       extract(year FROM ordered_at)::integer AS order_year,
       count(order_id) AS order_count,
       sum(total_amount) AS checkout_sales
FROM retail.orders
WHERE ordered_at >= DATE '2024-01-01'
  AND ordered_at < DATE '2026-01-01'
  AND order_status <> 'cancelled'
GROUP BY 1, 2
ORDER BY 1, 2;
```

## Example: weekly delivery duration by warehouse

Calculate elapsed time only for delivered shipments with both timestamps. `delivered_at - shipped_at` is shipment duration; it is not time from order placement.

```sql
SELECT date_trunc('week', s.delivered_at)::date AS delivery_week,
       w.city AS warehouse_city,
       avg(s.delivered_at - s.shipped_at) AS average_delivery_duration,
       count(s.shipment_id) AS delivered_shipments
FROM retail.shipments AS s
JOIN retail.warehouses AS w ON w.warehouse_id = s.warehouse_id
WHERE s.shipment_status = 'delivered'
  AND s.shipped_at IS NOT NULL
  AND s.delivered_at IS NOT NULL
  AND s.delivered_at >= DATE '2025-01-01'
  AND s.delivered_at < DATE '2026-01-01'
GROUP BY 1, 2
ORDER BY 1, 2;
```

## Example: monthly cart conversion rate

Use `retail.carts.created_at` to assign baskets to a month. The numerator is rows where `retail.carts.status = 'converted'`; the denominator counts all `retail.carts.cart_id` rows in that month. Do not join `cart_items` before counting carts because multiple item rows would inflate the denominator and numerator.

```sql
SELECT date_trunc('month', created_at)::date AS cart_month,
       count(cart_id) AS all_carts,
       count(cart_id) FILTER (WHERE status = 'converted') AS converted_carts,
       count(cart_id) FILTER (WHERE status = 'converted')::numeric
         / nullif(count(cart_id), 0) AS conversion_rate
FROM retail.carts
WHERE created_at >= DATE '2025-01-01'
  AND created_at < DATE '2026-01-01'
GROUP BY 1
ORDER BY 1;
```

## Example: weekly order and item activity by leaf subcategory

Use `orders.ordered_at` for order activity. Count distinct orders because one order can have multiple item rows; sum line sales or units only when those measures are requested. Filter the chosen range with an inclusive start and exclusive end. For monthly or yearly reports, replace the `date_trunc('week', ...)` grain with `month` or `year`.

```sql
SELECT date_trunc('week', o.ordered_at)::date AS period_start,
       c.category_name AS subcategory,
       count(DISTINCT o.order_id) AS order_count,
       sum(oi.quantity) AS units_sold,
       sum(oi.line_total) AS item_sales
FROM retail.orders AS o
JOIN retail.order_items AS oi ON oi.order_id = o.order_id
JOIN retail.product_variants AS v ON v.variant_id = oi.variant_id
JOIN retail.products AS p ON p.product_id = v.product_id
JOIN retail.product_categories AS pc
  ON pc.product_id = p.product_id AND pc.is_primary = true
JOIN retail.categories AS c ON c.category_id = pc.category_id
WHERE o.ordered_at >= DATE '2025-01-01'
  AND o.ordered_at < DATE '2026-01-01'
  AND o.order_status <> 'cancelled'
GROUP BY 1, 2
ORDER BY 1, 2;
```

## Example: average weekly orders by subcategory for the current month

This request returns one average per non-root subcategory. The date window is month-to-date. Aggregate to one count per time bucket and dimension first, then average the weekly counts. Count each order once per primary category and week, include every order status by default, and include zero-count buckets for weeks or subcategories with no orders. Do not average one-per-order rows.

```sql
WITH month_bounds AS (
    SELECT date_trunc('month', CURRENT_DATE)::date AS month_start,
           LEAST(
               (date_trunc('month', CURRENT_DATE) + INTERVAL '1 month')::date,
               CURRENT_DATE + 1
           ) AS end_exclusive
), weeks AS (
    SELECT generate_series(
               date_trunc('week', month_start::timestamp),
               date_trunc('week', (end_exclusive - 1)::timestamp),
               INTERVAL '1 week'
           )::date AS week_start
    FROM month_bounds
), subcategories AS (
    SELECT category_id, category_name
    FROM retail.categories
    WHERE parent_category_id IS NOT NULL
), weekly_counts AS (
    SELECT date_trunc('week', o.ordered_at)::date AS week_start,
           c.category_id,
           count(DISTINCT o.order_id)::numeric AS order_count
    FROM retail.orders AS o
    JOIN retail.order_items AS oi ON oi.order_id = o.order_id
    JOIN retail.product_variants AS v ON v.variant_id = oi.variant_id
    JOIN retail.products AS p ON p.product_id = v.product_id
    JOIN retail.product_categories AS pc
      ON pc.product_id = p.product_id AND pc.is_primary = true
    JOIN retail.categories AS c ON c.category_id = pc.category_id
    CROSS JOIN month_bounds AS b
    WHERE o.ordered_at >= b.month_start
      AND o.ordered_at < b.end_exclusive
      AND c.parent_category_id IS NOT NULL
    GROUP BY 1, 2
)
SELECT s.category_id,
       s.category_name AS subcategory,
       round(avg(coalesce(wc.order_count, 0)), 2) AS avg_orders_per_week
FROM subcategories AS s
CROSS JOIN weeks AS w
LEFT JOIN weekly_counts AS wc
  ON wc.category_id = s.category_id AND wc.week_start = w.week_start
GROUP BY s.category_id, s.category_name
ORDER BY avg_orders_per_week DESC, subcategory;
```

## Example: weekly order counts by each subcategory for a date range

For a weekly chart or table, return one distinct order count for each week and non-root subcategory. This is also the intended result when the user says “average per week for every week”: each week is a separate point and each subcategory is a separate line. Do not average or collapse away the weeks. Return long-format rows with `week_start`, `subcategory`, and `order_count`; set `seriesBy` to `subcategory` and `valueKey` to `order_count` so the frontend can infer a line chart. Use the same shape for daily, monthly, or yearly buckets by changing the `date_trunc` grain and the time-key alias. Replace the example bounds with the requested inclusive start and exclusive end. The generated week grid retains categories and weeks with zero orders; the full grid includes zero-count buckets as well as zero-order categories. Include cancelled orders unless the user explicitly asks to exclude them.

```sql
WITH bounds AS (
    SELECT DATE '2025-01-01' AS start_at,
           DATE '2026-01-01' AS end_at
), weeks AS (
    SELECT generate_series(
               date_trunc('week', start_at::timestamp),
               date_trunc('week', (end_at - 1)::timestamp),
               INTERVAL '1 week'
           )::date AS week_start
    FROM bounds
), subcategories AS (
    SELECT category_id, category_name
    FROM retail.categories
    WHERE parent_category_id IS NOT NULL
), weekly_counts AS (
    SELECT date_trunc('week', o.ordered_at)::date AS week_start,
           c.category_id,
           count(DISTINCT o.order_id) AS order_count
    FROM retail.orders AS o
    JOIN retail.order_items AS oi ON oi.order_id = o.order_id
    JOIN retail.product_variants AS v ON v.variant_id = oi.variant_id
    JOIN retail.products AS p ON p.product_id = v.product_id
    JOIN retail.product_categories AS pc
      ON pc.product_id = p.product_id AND pc.is_primary = true
    JOIN retail.categories AS c ON c.category_id = pc.category_id
    CROSS JOIN bounds AS b
    WHERE o.ordered_at >= b.start_at
      AND o.ordered_at < b.end_at
      AND c.parent_category_id IS NOT NULL
    GROUP BY 1, 2
)
SELECT w.week_start,
       s.category_id,
       s.category_name AS subcategory,
       coalesce(wc.order_count, 0) AS order_count
FROM weeks AS w
CROSS JOIN subcategories AS s
LEFT JOIN weekly_counts AS wc
  ON wc.week_start = w.week_start AND wc.category_id = s.category_id
ORDER BY w.week_start, subcategory;
```

## Example: daily order line chart by subcategory

For a daily subcategory chart, use `date_trunc('day', o.ordered_at)::date AS day_start` and count distinct orders at the day and subcategory grain. Keep every order status unless the user explicitly excludes one. Return long-format fields `day_start`, `subcategory`, and `order_count`; use `xKey=day_start`, `seriesBy=subcategory`, `valueKey=order_count`, and `chartType=auto`. Use a day/subcategory grid with `LEFT JOIN` so zero-count days and categories remain. The frontend infers a line chart from the daily x-axis.

## Example: monthly order line chart by subcategory

For a monthly subcategory chart over a date range, use `date_trunc('month', o.ordered_at)::date AS month_start` and count distinct orders at the month and subcategory grain. Use the requested half-open date range. Keep every order status unless the user explicitly excludes one. Return long-format fields `month_start`, `subcategory`, and `order_count`; use `xKey=month_start`, `seriesBy=subcategory`, `valueKey=order_count`, and `chartType=auto`. Use a month/subcategory grid with `LEFT JOIN` to retain zero-count months. The frontend infers a line chart from the monthly x-axis.

## Example: yearly order line chart by subcategory

For a yearly subcategory chart over multiple years, use `date_trunc('year', o.ordered_at)::date AS year_start` and count distinct orders at the year and subcategory grain. Keep every order status unless the user explicitly excludes one. Return long-format fields `year_start`, `subcategory`, and `order_count`; use `xKey=year_start`, `seriesBy=subcategory`, `valueKey=order_count`, and `chartType=auto`. Use a year/subcategory grid with `LEFT JOIN` to retain zero-count years. The frontend infers a line chart from the yearly x-axis.

## Example: monthly distinct orders by subcategory

For monthly order counts by subcategory, group distinct order IDs by `date_trunc('month', orders.ordered_at)` and the primary category ID. Use the requested half-open date range. Keep all order statuses unless the question explicitly excludes cancelled orders. If the user asks for every subcategory and month, build a month/category grid and left join the pre-aggregated counts so empty months are zero. If the user asks for average monthly orders, average the monthly counts after that aggregation.

## Example: customers and cancelled orders by subcategory

For a requested date range, count distinct customers across all matching orders and count cancelled orders separately. Keep the cancellation condition inside the aggregate filter; putting it in `WHERE` would remove other orders before counting customers. Count distinct order IDs because a subcategory order can have multiple matching lines. For dates December 1 through December 3 inclusive, use the half-open interval `ordered_at >= DATE '2026-12-01' AND ordered_at < DATE '2026-12-04'`.

```sql
SELECT c.category_name AS subcategory,
       count(DISTINCT o.customer_id) AS total_customers,
       count(DISTINCT o.order_id) FILTER (
           WHERE o.order_status = 'cancelled'
       ) AS cancelled_orders
FROM retail.orders AS o
JOIN retail.order_items AS oi ON oi.order_id = o.order_id
JOIN retail.product_variants AS v ON v.variant_id = oi.variant_id
JOIN retail.products AS p ON p.product_id = v.product_id
JOIN retail.product_categories AS pc
  ON pc.product_id = p.product_id AND pc.is_primary = true
JOIN retail.categories AS c ON c.category_id = pc.category_id
WHERE c.category_name = 'Cookware'
  AND o.ordered_at >= DATE '2026-12-01'
  AND o.ordered_at < DATE '2026-12-04'
GROUP BY c.category_name;
```

## Example: yearly order activity by top-level category

For top-level category reporting, recursively follow each primary leaf category's `parent_category_id` to the root. This includes nested paths such as Home → Kitchen → Cookware. The order-to-category join is `orders → order_items → product_variants → products → product_categories → categories`.

```sql
WITH RECURSIVE category_ancestors AS (
    SELECT category_id AS leaf_id,
           category_id AS ancestor_id,
           parent_category_id
    FROM retail.categories
    UNION ALL
    SELECT ca.leaf_id,
           parent.category_id AS ancestor_id,
           parent.parent_category_id
    FROM category_ancestors AS ca
    JOIN retail.categories AS parent
      ON parent.category_id = ca.parent_category_id
), root_for_leaf AS (
    SELECT leaf_id, ancestor_id AS root_category_id
    FROM category_ancestors
    WHERE parent_category_id IS NULL
)
SELECT date_trunc('year', o.ordered_at)::date AS order_year,
       root.category_name AS top_level_category,
       count(DISTINCT o.order_id) AS order_count,
       sum(oi.line_total) AS item_sales
FROM retail.orders AS o
JOIN retail.order_items AS oi ON oi.order_id = o.order_id
JOIN retail.product_variants AS v ON v.variant_id = oi.variant_id
JOIN retail.products AS p ON p.product_id = v.product_id
JOIN retail.product_categories AS pc
  ON pc.product_id = p.product_id AND pc.is_primary = true
JOIN root_for_leaf AS r ON r.leaf_id = pc.category_id
JOIN retail.categories AS root ON root.category_id = r.root_category_id
WHERE o.ordered_at >= DATE '2023-01-01'
  AND o.ordered_at < DATE '2027-01-01'
  AND o.order_status <> 'cancelled'
GROUP BY 1, 2
ORDER BY 1, 2;
```

## Example: monthly return activity by leaf subcategory

Use `returns.requested_at` for return-request activity. A return case is one return row; returned units are at `return_items.quantity` grain. Attribute returned items to the category of the original purchased order line through `return_items → order_items → product_variants → products → product_categories → categories`. Change the date-trunc grain to `week` or `year` for those cadences and keep the date boundaries half-open. Return history is a small illustrative seed, not part of the 20,000-order trend generator, so category/date results can be sparse.

```sql
SELECT date_trunc('month', r.requested_at)::date AS request_month,
       c.category_name AS subcategory,
       r.return_status,
       count(DISTINCT r.return_id) AS return_cases,
       sum(ri.quantity) AS returned_units
FROM retail.returns AS r
JOIN retail.return_items AS ri ON ri.return_id = r.return_id
JOIN retail.order_items AS oi ON oi.order_item_id = ri.order_item_id
JOIN retail.product_variants AS v ON v.variant_id = oi.variant_id
JOIN retail.products AS p ON p.product_id = v.product_id
JOIN retail.product_categories AS pc
  ON pc.product_id = p.product_id AND pc.is_primary = true
JOIN retail.categories AS c ON c.category_id = pc.category_id
WHERE r.requested_at >= DATE '2024-01-01'
  AND r.requested_at < DATE '2026-01-01'
GROUP BY 1, 2, 3
ORDER BY 1, 2, 3;
```

## Example: yearly return activity by top-level category

Use the request timestamp for yearly return activity and the recursive category ancestry for top-level rollups. Count distinct return cases separately from returned units. For resolution trends, use `returns.resolved_at`; for refunded money, sum `return_items.refund_amount` and filter to refunded cases.

```sql
WITH RECURSIVE category_ancestors AS (
    SELECT category_id AS leaf_id,
           category_id AS ancestor_id,
           parent_category_id
    FROM retail.categories
    UNION ALL
    SELECT ca.leaf_id,
           parent.category_id AS ancestor_id,
           parent.parent_category_id
    FROM category_ancestors AS ca
    JOIN retail.categories AS parent
      ON parent.category_id = ca.parent_category_id
), root_for_leaf AS (
    SELECT leaf_id, ancestor_id AS root_category_id
    FROM category_ancestors
    WHERE parent_category_id IS NULL
)
SELECT date_trunc('year', r.requested_at)::date AS request_year,
       root.category_name AS top_level_category,
       count(DISTINCT r.return_id) AS return_cases,
       sum(ri.quantity) AS returned_units
FROM retail.returns AS r
JOIN retail.return_items AS ri ON ri.return_id = r.return_id
JOIN retail.order_items AS oi ON oi.order_item_id = ri.order_item_id
JOIN retail.product_variants AS v ON v.variant_id = oi.variant_id
JOIN retail.products AS p ON p.product_id = v.product_id
JOIN retail.product_categories AS pc
  ON pc.product_id = p.product_id AND pc.is_primary = true
JOIN root_for_leaf AS roots ON roots.leaf_id = pc.category_id
JOIN retail.categories AS root ON root.category_id = roots.root_category_id
WHERE r.requested_at >= DATE '2023-01-01'
  AND r.requested_at < DATE '2026-01-01'
GROUP BY 1, 2
ORDER BY 1, 2;
```

This guide describes business semantics and reporting rules. The DDL comments describe individual table and column meanings. The 20,000 customer/order records themselves are not training documents and must not be embedded.
