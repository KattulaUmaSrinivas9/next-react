-- Training reference DDL only. No inserts or generated demo data.
-- Source of truth for the runnable database remains outputs/walmart_commerce_complete_setup.sql.

CREATE SCHEMA IF NOT EXISTS retail;

CREATE TABLE IF NOT EXISTS retail.customers (
    customer_id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email             text NOT NULL UNIQUE,
    first_name        text NOT NULL,
    last_name         text NOT NULL,
    phone             text,
    created_at        timestamptz NOT NULL DEFAULT now(),
    account_status    text NOT NULL DEFAULT 'active' CHECK (account_status IN ('active','inactive','blocked'))
);

CREATE TABLE IF NOT EXISTS retail.customer_addresses (
    address_id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    customer_id       bigint NOT NULL REFERENCES retail.customers(customer_id),
    label             text NOT NULL DEFAULT 'home',
    recipient_name    text NOT NULL,
    address_line1     text NOT NULL,
    address_line2     text,
    city              text NOT NULL,
    state_code        text NOT NULL,
    postal_code       text NOT NULL,
    country_code      char(2) NOT NULL DEFAULT 'US',
    is_default        boolean NOT NULL DEFAULT false,
    created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS retail.sellers (
    seller_id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    seller_name       text NOT NULL,
    seller_type       text NOT NULL DEFAULT 'marketplace' CHECK (seller_type IN ('first_party','marketplace')),
    email             text UNIQUE,
    status            text NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','terminated')),
    joined_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS retail.categories (
    category_id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    parent_category_id bigint REFERENCES retail.categories(category_id),
    category_name     text NOT NULL,
    slug              text NOT NULL UNIQUE,
    description       text,
    is_active         boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS retail.products (
    product_id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    seller_id         bigint NOT NULL REFERENCES retail.sellers(seller_id),
    product_name      text NOT NULL,
    brand             text,
    description       text,
    product_type      text NOT NULL DEFAULT 'physical' CHECK (product_type IN ('physical','digital','service')),
    status            text NOT NULL DEFAULT 'active' CHECK (status IN ('draft','active','inactive','discontinued')),
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS retail.product_variants (
    variant_id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    product_id        bigint NOT NULL REFERENCES retail.products(product_id),
    sku               text NOT NULL UNIQUE,
    variant_name      text NOT NULL DEFAULT 'Default',
    attributes        jsonb NOT NULL DEFAULT '{}'::jsonb,
    price             numeric(12,2) NOT NULL CHECK (price >= 0),
    currency_code     char(3) NOT NULL DEFAULT 'USD',
    weight_oz         numeric(10,2) CHECK (weight_oz IS NULL OR weight_oz >= 0),
    is_active         boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS retail.product_categories (
    product_id        bigint NOT NULL REFERENCES retail.products(product_id),
    category_id       bigint NOT NULL REFERENCES retail.categories(category_id),
    is_primary        boolean NOT NULL DEFAULT false,
    PRIMARY KEY (product_id, category_id)
);

CREATE TABLE IF NOT EXISTS retail.warehouses (
    warehouse_id      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    warehouse_name    text NOT NULL,
    city              text NOT NULL,
    state_code        text NOT NULL,
    postal_code       text NOT NULL,
    country_code      char(2) NOT NULL DEFAULT 'US',
    warehouse_type    text NOT NULL DEFAULT 'fulfillment' CHECK (warehouse_type IN ('fulfillment','store','partner')),
    is_active         boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS retail.inventory (
    variant_id        bigint NOT NULL REFERENCES retail.product_variants(variant_id),
    warehouse_id      bigint NOT NULL REFERENCES retail.warehouses(warehouse_id),
    quantity_on_hand  integer NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
    quantity_reserved integer NOT NULL DEFAULT 0 CHECK (quantity_reserved >= 0),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (variant_id, warehouse_id),
    CHECK (quantity_reserved <= quantity_on_hand)
);

CREATE TABLE IF NOT EXISTS retail.carts (
    cart_id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    customer_id       bigint REFERENCES retail.customers(customer_id),
    session_token     text UNIQUE,
    status            text NOT NULL DEFAULT 'open' CHECK (status IN ('open','converted','abandoned')),
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    CHECK (customer_id IS NOT NULL OR session_token IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS retail.cart_items (
    cart_item_id      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    cart_id           bigint NOT NULL REFERENCES retail.carts(cart_id) ON DELETE CASCADE,
    variant_id        bigint NOT NULL REFERENCES retail.product_variants(variant_id),
    quantity          integer NOT NULL CHECK (quantity > 0),
    added_at          timestamptz NOT NULL DEFAULT now(),
    UNIQUE (cart_id, variant_id)
);

CREATE TABLE IF NOT EXISTS retail.orders (
    order_id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_number      text NOT NULL UNIQUE,
    customer_id       bigint NOT NULL REFERENCES retail.customers(customer_id),
    shipping_address_id bigint REFERENCES retail.customer_addresses(address_id),
    order_status      text NOT NULL DEFAULT 'pending' CHECK (order_status IN ('pending','confirmed','processing','shipped','delivered','cancelled','partially_returned','returned')),
    ordered_at        timestamptz NOT NULL DEFAULT now(),
    currency_code     char(3) NOT NULL DEFAULT 'USD',
    subtotal          numeric(12,2) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
    tax_amount        numeric(12,2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
    shipping_amount   numeric(12,2) NOT NULL DEFAULT 0 CHECK (shipping_amount >= 0),
    discount_amount   numeric(12,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
    total_amount      numeric(12,2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0)
);

CREATE TABLE IF NOT EXISTS retail.order_items (
    order_item_id     bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id          bigint NOT NULL REFERENCES retail.orders(order_id) ON DELETE CASCADE,
    variant_id        bigint NOT NULL REFERENCES retail.product_variants(variant_id),
    seller_id         bigint NOT NULL REFERENCES retail.sellers(seller_id),
    quantity          integer NOT NULL CHECK (quantity > 0),
    unit_price        numeric(12,2) NOT NULL CHECK (unit_price >= 0),
    line_discount     numeric(12,2) NOT NULL DEFAULT 0 CHECK (line_discount >= 0),
    line_total        numeric(12,2) NOT NULL CHECK (line_total >= 0),
    UNIQUE (order_id, variant_id)
);

CREATE TABLE IF NOT EXISTS retail.payments (
    payment_id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id          bigint NOT NULL REFERENCES retail.orders(order_id),
    payment_method    text NOT NULL CHECK (payment_method IN ('credit_card','debit_card','gift_card','paypal','wallet','other')),
    payment_status    text NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending','authorized','captured','failed','refunded','partially_refunded')),
    amount            numeric(12,2) NOT NULL CHECK (amount >= 0),
    currency_code     char(3) NOT NULL DEFAULT 'USD',
    transaction_ref   text UNIQUE,
    paid_at           timestamptz
);

CREATE TABLE IF NOT EXISTS retail.shipments (
    shipment_id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id          bigint NOT NULL REFERENCES retail.orders(order_id),
    warehouse_id      bigint REFERENCES retail.warehouses(warehouse_id),
    carrier           text,
    tracking_number   text UNIQUE,
    shipment_status   text NOT NULL DEFAULT 'label_created' CHECK (shipment_status IN ('label_created','in_transit','delivered','exception','cancelled')),
    shipped_at        timestamptz,
    delivered_at      timestamptz,
    CHECK (delivered_at IS NULL OR shipped_at IS NULL OR delivered_at >= shipped_at)
);

CREATE TABLE IF NOT EXISTS retail.returns (
    return_id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id          bigint NOT NULL REFERENCES retail.orders(order_id),
    customer_id       bigint NOT NULL REFERENCES retail.customers(customer_id),
    return_status     text NOT NULL DEFAULT 'requested' CHECK (return_status IN ('requested','approved','received','rejected','refunded','closed')),
    reason            text NOT NULL,
    requested_at      timestamptz NOT NULL DEFAULT now(),
    resolved_at       timestamptz
);

CREATE TABLE IF NOT EXISTS retail.return_items (
    return_item_id    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    return_id         bigint NOT NULL REFERENCES retail.returns(return_id) ON DELETE CASCADE,
    order_item_id     bigint NOT NULL REFERENCES retail.order_items(order_item_id),
    quantity          integer NOT NULL CHECK (quantity > 0),
    refund_amount     numeric(12,2) NOT NULL CHECK (refund_amount >= 0),
    item_condition    text CHECK (item_condition IN ('unopened','opened','damaged','unknown'))
);

CREATE TABLE IF NOT EXISTS retail.reviews (
    review_id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    product_id        bigint NOT NULL REFERENCES retail.products(product_id),
    customer_id       bigint NOT NULL REFERENCES retail.customers(customer_id),
    order_item_id     bigint REFERENCES retail.order_items(order_item_id),
    rating            smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
    review_title      text,
    review_text       text,
    review_status     text NOT NULL DEFAULT 'published' CHECK (review_status IN ('pending','published','hidden','rejected')),
    created_at        timestamptz NOT NULL DEFAULT now(),
    UNIQUE (customer_id, product_id, order_item_id)
);

CREATE TABLE IF NOT EXISTS retail.promotions (
    promotion_id      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    promo_code        text NOT NULL UNIQUE,
    promotion_name    text NOT NULL,
    description       text,
    discount_type     text NOT NULL CHECK (discount_type IN ('percent','fixed_amount')),
    discount_value    numeric(12,2) NOT NULL CHECK (discount_value > 0),
    starts_at         timestamptz NOT NULL,
    ends_at           timestamptz NOT NULL,
    is_active         boolean NOT NULL DEFAULT true,
    CHECK (ends_at > starts_at)
);

CREATE TABLE IF NOT EXISTS retail.order_promotions (
    order_id          bigint NOT NULL REFERENCES retail.orders(order_id) ON DELETE CASCADE,
    promotion_id      bigint NOT NULL REFERENCES retail.promotions(promotion_id),
    discount_amount   numeric(12,2) NOT NULL CHECK (discount_amount >= 0),
    PRIMARY KEY (order_id, promotion_id)
);

CREATE INDEX IF NOT EXISTS customers_created_at_idx ON retail.customers(created_at);
CREATE INDEX IF NOT EXISTS products_seller_status_idx ON retail.products(seller_id, status);
CREATE INDEX IF NOT EXISTS product_variants_product_idx ON retail.product_variants(product_id);
CREATE INDEX IF NOT EXISTS inventory_warehouse_idx ON retail.inventory(warehouse_id);
CREATE INDEX IF NOT EXISTS carts_customer_status_idx ON retail.carts(customer_id, status);
CREATE INDEX IF NOT EXISTS orders_customer_ordered_idx ON retail.orders(customer_id, ordered_at DESC);
CREATE INDEX IF NOT EXISTS orders_status_ordered_idx ON retail.orders(order_status, ordered_at DESC);
CREATE INDEX IF NOT EXISTS order_items_order_idx ON retail.order_items(order_id);
CREATE INDEX IF NOT EXISTS order_items_variant_idx ON retail.order_items(variant_id);
CREATE INDEX IF NOT EXISTS payments_order_status_idx ON retail.payments(order_id, payment_status);
CREATE INDEX IF NOT EXISTS shipments_order_idx ON retail.shipments(order_id);
CREATE INDEX IF NOT EXISTS returns_order_idx ON retail.returns(order_id);
CREATE INDEX IF NOT EXISTS reviews_product_status_idx ON retail.reviews(product_id, review_status);
CREATE INDEX IF NOT EXISTS promotions_active_window_idx ON retail.promotions(is_active, starts_at, ends_at);

COMMENT ON SCHEMA retail IS 'Illustrative Walmart.com-inspired online retail schema for analytics and text-to-SQL prototyping.';
COMMENT ON TABLE retail.customers IS 'People who shop on the storefront; one customer can have many addresses, carts, and orders.';
COMMENT ON TABLE retail.customer_addresses IS 'Saved customer delivery addresses. Orders may reference an address as it existed for checkout.';
COMMENT ON TABLE retail.sellers IS 'Retail operator or marketplace merchant responsible for a product listing.';
COMMENT ON TABLE retail.categories IS 'Multi-level browse taxonomy containing top-level categories and nested subcategories; parent_category_id links each child category to its immediate parent.';
COMMENT ON TABLE retail.products IS 'Sellable catalog concepts, owned by a seller; variants carry SKU-level price and attributes.';
COMMENT ON TABLE retail.product_variants IS 'SKU-level product option such as size or color, with current price and JSON attributes.';
COMMENT ON TABLE retail.product_categories IS 'Many-to-many bridge assigning products to browse categories.';
COMMENT ON TABLE retail.warehouses IS 'Fulfillment, store, or partner locations holding inventory.';
COMMENT ON TABLE retail.inventory IS 'On-hand and reserved quantities for each variant at each warehouse.';
COMMENT ON TABLE retail.carts IS 'Active or historical shopping baskets, linked to an account or anonymous session.';
COMMENT ON TABLE retail.cart_items IS 'SKU quantities currently recorded in a cart.';
COMMENT ON TABLE retail.orders IS 'Checkout-level purchase and financial totals, belonging to one customer.';
COMMENT ON TABLE retail.order_items IS 'SKU lines purchased in an order, including seller and checkout price snapshots.';
COMMENT ON TABLE retail.payments IS 'Payment attempts or captures associated with an order; an order can have multiple rows.';
COMMENT ON TABLE retail.shipments IS 'Shipment events for an order; one order can be split across shipments.';
COMMENT ON TABLE retail.returns IS 'Customer return cases associated with an order.';
COMMENT ON TABLE retail.return_items IS 'Returned quantities and refund amounts for specific purchased order lines.';
COMMENT ON TABLE retail.reviews IS 'Customer product ratings and review text, optionally tied to a verified order line.';
COMMENT ON TABLE retail.promotions IS 'Discount offers with codes, validity windows, and discount rules.';
COMMENT ON TABLE retail.order_promotions IS 'Many-to-many record of promotions applied to orders and their realized discount.';

-- Column descriptions are stored in PostgreSQL's system catalog and can be
-- extracted with obj_description()/col_description() for AI schema grounding.
COMMENT ON COLUMN retail.customers.customer_id IS 'Primary key identifying one shopper account.';
COMMENT ON COLUMN retail.customers.email IS 'Unique email address used for customer contact and account lookup.';
COMMENT ON COLUMN retail.customers.first_name IS 'Customer given name.';
COMMENT ON COLUMN retail.customers.last_name IS 'Customer family name.';
COMMENT ON COLUMN retail.customers.phone IS 'Optional customer telephone number.';
COMMENT ON COLUMN retail.customers.created_at IS 'Timestamp when the customer account was created.';
COMMENT ON COLUMN retail.customers.account_status IS 'Account state: active, inactive, or blocked.';

COMMENT ON COLUMN retail.customer_addresses.address_id IS 'Primary key identifying one saved delivery address.';
COMMENT ON COLUMN retail.customer_addresses.customer_id IS 'Customer who owns this saved address; references customers.customer_id.';
COMMENT ON COLUMN retail.customer_addresses.label IS 'Customer-facing address label such as home or work.';
COMMENT ON COLUMN retail.customer_addresses.recipient_name IS 'Name of the person receiving deliveries at this address.';
COMMENT ON COLUMN retail.customer_addresses.address_line1 IS 'Street address, building, or primary delivery line.';
COMMENT ON COLUMN retail.customer_addresses.address_line2 IS 'Optional apartment, suite, or secondary delivery line.';
COMMENT ON COLUMN retail.customer_addresses.city IS 'Delivery city.';
COMMENT ON COLUMN retail.customer_addresses.state_code IS 'State or province abbreviation used for delivery geography.';
COMMENT ON COLUMN retail.customer_addresses.postal_code IS 'Postal or ZIP code used for delivery geography.';
COMMENT ON COLUMN retail.customer_addresses.country_code IS 'Two-letter country code; defaults to US.';
COMMENT ON COLUMN retail.customer_addresses.is_default IS 'Whether this is the customer''s preferred saved address.';
COMMENT ON COLUMN retail.customer_addresses.created_at IS 'Timestamp when this address was saved.';

COMMENT ON COLUMN retail.sellers.seller_id IS 'Primary key identifying one retail or marketplace seller.';
COMMENT ON COLUMN retail.sellers.seller_name IS 'Display name of the seller.';
COMMENT ON COLUMN retail.sellers.seller_type IS 'Seller channel: first_party or marketplace.';
COMMENT ON COLUMN retail.sellers.email IS 'Optional unique seller contact email.';
COMMENT ON COLUMN retail.sellers.status IS 'Seller account state: active, paused, or terminated.';
COMMENT ON COLUMN retail.sellers.joined_at IS 'Timestamp when the seller joined the platform.';

COMMENT ON COLUMN retail.categories.category_id IS 'Primary key identifying one catalog category.';
COMMENT ON COLUMN retail.categories.parent_category_id IS 'Optional immediate parent category; NULL means top-level, and a self-reference supports any number of nested subcategory levels.';
COMMENT ON COLUMN retail.categories.category_name IS 'Human-readable category name.';
COMMENT ON COLUMN retail.categories.slug IS 'Unique URL-friendly category identifier.';
COMMENT ON COLUMN retail.categories.description IS 'Optional explanation of the products in this category.';
COMMENT ON COLUMN retail.categories.is_active IS 'Whether the category is currently available for browsing.';

COMMENT ON COLUMN retail.products.product_id IS 'Primary key identifying one catalog product listing.';
COMMENT ON COLUMN retail.products.seller_id IS 'Current seller responsible for the listing; references sellers.seller_id.';
COMMENT ON COLUMN retail.products.product_name IS 'Customer-facing name of the product.';
COMMENT ON COLUMN retail.products.brand IS 'Product brand name, when known.';
COMMENT ON COLUMN retail.products.description IS 'Long-form product details shown to shoppers.';
COMMENT ON COLUMN retail.products.product_type IS 'Catalog type: physical, digital, or service.';
COMMENT ON COLUMN retail.products.status IS 'Listing lifecycle state: draft, active, inactive, or discontinued.';
COMMENT ON COLUMN retail.products.created_at IS 'Timestamp when the product listing was created.';
COMMENT ON COLUMN retail.products.updated_at IS 'Timestamp when the product listing was last updated.';

COMMENT ON COLUMN retail.product_variants.variant_id IS 'Primary key identifying one purchasable product option.';
COMMENT ON COLUMN retail.product_variants.product_id IS 'Parent product listing; references products.product_id.';
COMMENT ON COLUMN retail.product_variants.sku IS 'Unique stock keeping unit for this purchasable variant.';
COMMENT ON COLUMN retail.product_variants.variant_name IS 'Display label for the option, such as Large / Blue.';
COMMENT ON COLUMN retail.product_variants.price IS 'Current catalog price per unit, in currency_code.';
COMMENT ON COLUMN retail.product_variants.currency_code IS 'Three-letter currency code for the current catalog price.';
COMMENT ON COLUMN retail.product_variants.weight_oz IS 'Optional shipping weight in ounces.';
COMMENT ON COLUMN retail.product_variants.is_active IS 'Whether shoppers can currently purchase this variant.';

COMMENT ON COLUMN retail.product_categories.product_id IS 'Product assigned to the category; references products.product_id.';
COMMENT ON COLUMN retail.product_categories.category_id IS 'Category assigned to the product; references categories.category_id.';
COMMENT ON COLUMN retail.product_categories.is_primary IS 'Whether this is the product''s preferred category assignment.';

COMMENT ON COLUMN retail.warehouses.warehouse_id IS 'Primary key identifying one inventory or fulfillment location.';
COMMENT ON COLUMN retail.warehouses.warehouse_name IS 'Human-readable location name.';
COMMENT ON COLUMN retail.warehouses.city IS 'City where the location operates.';
COMMENT ON COLUMN retail.warehouses.state_code IS 'State or province abbreviation for the location.';
COMMENT ON COLUMN retail.warehouses.postal_code IS 'Postal or ZIP code for the location.';
COMMENT ON COLUMN retail.warehouses.country_code IS 'Two-letter country code; defaults to US.';
COMMENT ON COLUMN retail.warehouses.warehouse_type IS 'Location role: fulfillment, store, or partner.';
COMMENT ON COLUMN retail.warehouses.is_active IS 'Whether the location is currently active.';

COMMENT ON COLUMN retail.inventory.variant_id IS 'Product variant whose stock is recorded; part of the composite primary key.';
COMMENT ON COLUMN retail.inventory.warehouse_id IS 'Location holding stock; part of the composite primary key.';
COMMENT ON COLUMN retail.inventory.quantity_on_hand IS 'Physical units recorded at the warehouse.';
COMMENT ON COLUMN retail.inventory.quantity_reserved IS 'Units allocated to open fulfillment work; cannot exceed quantity_on_hand.';
COMMENT ON COLUMN retail.inventory.updated_at IS 'Timestamp when this inventory position was last updated.';

COMMENT ON COLUMN retail.carts.cart_id IS 'Primary key identifying one shopping basket.';
COMMENT ON COLUMN retail.carts.customer_id IS 'Account owner for a signed-in cart; null for an anonymous cart.';
COMMENT ON COLUMN retail.carts.session_token IS 'Unique anonymous session identifier; required when customer_id is null.';
COMMENT ON COLUMN retail.carts.status IS 'Basket state: open, converted, or abandoned.';
COMMENT ON COLUMN retail.carts.created_at IS 'Timestamp when the basket was created.';
COMMENT ON COLUMN retail.carts.updated_at IS 'Timestamp when the basket was last updated.';

COMMENT ON COLUMN retail.cart_items.cart_item_id IS 'Primary key identifying one basket line.';
COMMENT ON COLUMN retail.cart_items.cart_id IS 'Basket containing this line; references carts.cart_id.';
COMMENT ON COLUMN retail.cart_items.variant_id IS 'Variant selected for this basket line; references product_variants.variant_id.';
COMMENT ON COLUMN retail.cart_items.quantity IS 'Positive number of units of this variant in the basket.';
COMMENT ON COLUMN retail.cart_items.added_at IS 'Timestamp when the variant was added to the basket.';

COMMENT ON COLUMN retail.orders.order_id IS 'Primary key identifying one checkout order.';
COMMENT ON COLUMN retail.orders.order_number IS 'Unique human-facing order identifier.';
COMMENT ON COLUMN retail.orders.customer_id IS 'Customer who placed the order; references customers.customer_id.';
COMMENT ON COLUMN retail.orders.shipping_address_id IS 'Saved address reference used for delivery, when retained.';
COMMENT ON COLUMN retail.orders.order_status IS 'Checkout lifecycle state, from pending through delivery, cancellation, or return.';
COMMENT ON COLUMN retail.orders.ordered_at IS 'Timestamp when the customer placed the order.';
COMMENT ON COLUMN retail.orders.currency_code IS 'Three-letter currency code for the stored order amounts.';
COMMENT ON COLUMN retail.orders.subtotal IS 'Item subtotal before tax, shipping, and discounts.';
COMMENT ON COLUMN retail.orders.tax_amount IS 'Tax charged on the order.';
COMMENT ON COLUMN retail.orders.shipping_amount IS 'Shipping charge on the order.';
COMMENT ON COLUMN retail.orders.discount_amount IS 'Total discount applied to the order.';

COMMENT ON COLUMN retail.order_items.order_item_id IS 'Primary key identifying one purchased order line.';
COMMENT ON COLUMN retail.order_items.order_id IS 'Checkout containing this line; references orders.order_id.';
COMMENT ON COLUMN retail.order_items.variant_id IS 'Purchased SKU variant; references product_variants.variant_id.';
COMMENT ON COLUMN retail.order_items.seller_id IS 'Seller recorded for this line at purchase time.';
COMMENT ON COLUMN retail.order_items.quantity IS 'Number of units purchased on this line.';
COMMENT ON COLUMN retail.order_items.line_discount IS 'Discount amount applied to this order line.';
COMMENT ON COLUMN retail.order_items.line_total IS 'Extended line amount after line discount, in the order currency.';

COMMENT ON COLUMN retail.payments.payment_id IS 'Primary key identifying one payment record.';
COMMENT ON COLUMN retail.payments.order_id IS 'Order this payment applies to; references orders.order_id.';
COMMENT ON COLUMN retail.payments.payment_method IS 'Tender type used, such as credit card, gift card, or wallet.';
COMMENT ON COLUMN retail.payments.payment_status IS 'Payment lifecycle state including authorization, capture, failure, and refund.';
COMMENT ON COLUMN retail.payments.amount IS 'Amount represented by this payment record.';
COMMENT ON COLUMN retail.payments.currency_code IS 'Three-letter currency code for the payment amount.';
COMMENT ON COLUMN retail.payments.transaction_ref IS 'Optional unique external processor transaction reference.';
COMMENT ON COLUMN retail.payments.paid_at IS 'Timestamp payment was completed or captured, when applicable.';

COMMENT ON COLUMN retail.shipments.shipment_id IS 'Primary key identifying one package or shipment.';
COMMENT ON COLUMN retail.shipments.order_id IS 'Order fulfilled by this shipment; references orders.order_id.';
COMMENT ON COLUMN retail.shipments.warehouse_id IS 'Origin location for this shipment, when known.';
COMMENT ON COLUMN retail.shipments.carrier IS 'Carrier responsible for transportation.';
COMMENT ON COLUMN retail.shipments.tracking_number IS 'Optional unique carrier tracking identifier.';
COMMENT ON COLUMN retail.shipments.shipment_status IS 'Fulfillment state such as label created, in transit, or delivered.';
COMMENT ON COLUMN retail.shipments.shipped_at IS 'Timestamp the shipment left the fulfillment location.';
COMMENT ON COLUMN retail.shipments.delivered_at IS 'Timestamp delivery was recorded.';

COMMENT ON COLUMN retail.returns.return_id IS 'Primary key identifying one return case.';
COMMENT ON COLUMN retail.returns.order_id IS 'Original order associated with the return.';
COMMENT ON COLUMN retail.returns.customer_id IS 'Customer requesting or owning the return.';
COMMENT ON COLUMN retail.returns.return_status IS 'Return workflow state from request through refund or closure.';
COMMENT ON COLUMN retail.returns.reason IS 'Customer or operational reason provided for the return.';
COMMENT ON COLUMN retail.returns.requested_at IS 'Timestamp the return was requested.';
COMMENT ON COLUMN retail.returns.resolved_at IS 'Timestamp the return case was resolved, when applicable.';

COMMENT ON COLUMN retail.return_items.return_item_id IS 'Primary key identifying one returned order line entry.';
COMMENT ON COLUMN retail.return_items.return_id IS 'Return case containing this item.';
COMMENT ON COLUMN retail.return_items.order_item_id IS 'Original purchased line being returned.';
COMMENT ON COLUMN retail.return_items.quantity IS 'Number of units returned from the original order line.';
COMMENT ON COLUMN retail.return_items.refund_amount IS 'Refund amount associated with these returned units.';
COMMENT ON COLUMN retail.return_items.item_condition IS 'Observed condition: unopened, opened, damaged, or unknown.';

COMMENT ON COLUMN retail.reviews.review_id IS 'Primary key identifying one customer review.';
COMMENT ON COLUMN retail.reviews.product_id IS 'Reviewed product listing.';
COMMENT ON COLUMN retail.reviews.customer_id IS 'Customer who submitted the review.';
COMMENT ON COLUMN retail.reviews.order_item_id IS 'Optional purchased order line that can support purchase verification.';
COMMENT ON COLUMN retail.reviews.rating IS 'Customer score from 1 (lowest) to 5 (highest).' ;
COMMENT ON COLUMN retail.reviews.review_title IS 'Optional short review headline.';
COMMENT ON COLUMN retail.reviews.review_text IS 'Optional customer-written review body.';
COMMENT ON COLUMN retail.reviews.review_status IS 'Moderation and visibility state of the review.';
COMMENT ON COLUMN retail.reviews.created_at IS 'Timestamp when the review was submitted.';

COMMENT ON COLUMN retail.promotions.promotion_id IS 'Primary key identifying one discount offer.';
COMMENT ON COLUMN retail.promotions.promo_code IS 'Unique code a shopper may apply at checkout.';
COMMENT ON COLUMN retail.promotions.promotion_name IS 'Human-readable promotion name.';
COMMENT ON COLUMN retail.promotions.description IS 'Optional explanation of promotion eligibility or terms.';
COMMENT ON COLUMN retail.promotions.discount_type IS 'Discount calculation type: percent or fixed_amount.';
COMMENT ON COLUMN retail.promotions.discount_value IS 'Configured discount magnitude; interpretation depends on discount_type.';
COMMENT ON COLUMN retail.promotions.starts_at IS 'Timestamp when the offer becomes valid.';
COMMENT ON COLUMN retail.promotions.ends_at IS 'Timestamp when the offer expires.';
COMMENT ON COLUMN retail.promotions.is_active IS 'Administrative flag indicating whether the offer is enabled.';

COMMENT ON COLUMN retail.order_promotions.order_id IS 'Order receiving the offer; part of the composite primary key.';
COMMENT ON COLUMN retail.order_promotions.promotion_id IS 'Promotion applied to the order; part of the composite primary key.';
COMMENT ON COLUMN retail.order_promotions.discount_amount IS 'Realized discount amount attributed to this promotion on this order.';

COMMENT ON COLUMN retail.orders.total_amount IS 'Checkout total after discounts, including tax and shipping; not recomputed automatically.';
COMMENT ON COLUMN retail.order_items.unit_price IS 'Price captured at purchase time, independent of later catalog price changes.';
COMMENT ON COLUMN retail.product_variants.attributes IS 'Flexible variant dimensions, for example {"color":"blue","size":"M"}.';
