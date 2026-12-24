CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE IF NOT EXISTS users(
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), name VARCHAR(100) NOT NULL,
 email VARCHAR(255) UNIQUE NOT NULL, password_hash TEXT NOT NULL, phone VARCHAR(30),
 role VARCHAR(20) NOT NULL CHECK(role IN ('customer','restaurant','delivery','supplier','inventory','admin')),
 is_active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS restaurants(
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), owner_id UUID NOT NULL REFERENCES users(id),
 name VARCHAR(160) NOT NULL, description TEXT, city VARCHAR(100) NOT NULL DEFAULT 'Kano',
 delivery_fee NUMERIC(12,2) NOT NULL DEFAULT 0, minimum_order NUMERIC(12,2) NOT NULL DEFAULT 0,
 is_active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(owner_id,name)
);
CREATE TABLE IF NOT EXISTS restaurant_members(
 restaurant_id UUID REFERENCES restaurants(id) ON DELETE CASCADE,
 user_id UUID REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY(restaurant_id,user_id)
);
CREATE TABLE IF NOT EXISTS menu_items(
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
 name VARCHAR(160) NOT NULL, description TEXT, price NUMERIC(12,2) NOT NULL CHECK(price>=0),
 image_url TEXT, category VARCHAR(100), is_available BOOLEAN NOT NULL DEFAULT TRUE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS orders(
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), customer_id UUID NOT NULL REFERENCES users(id),
 restaurant_id UUID NOT NULL REFERENCES restaurants(id), total_amount NUMERIC(12,2) NOT NULL,
 delivery_fee NUMERIC(12,2) NOT NULL DEFAULT 0,
 status VARCHAR(30) NOT NULL DEFAULT 'pending',
 delivery_address TEXT NOT NULL, customer_phone VARCHAR(30) NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS order_items(
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
 menu_item_id UUID REFERENCES menu_items(id), item_name VARCHAR(160) NOT NULL,
 unit_price NUMERIC(12,2) NOT NULL, quantity INTEGER NOT NULL CHECK(quantity>0)
);
CREATE TABLE IF NOT EXISTS payments(
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), order_id UUID NOT NULL REFERENCES orders(id),
 reference VARCHAR(180) UNIQUE NOT NULL, amount_kobo BIGINT NOT NULL,
 status VARCHAR(20) NOT NULL DEFAULT 'pending', provider VARCHAR(30) NOT NULL,
 provider_reference TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS inventory_items(
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
 name VARCHAR(160) NOT NULL, quantity NUMERIC(12,2) NOT NULL DEFAULT 0, unit VARCHAR(40) NOT NULL,
 reorder_level NUMERIC(12,2) NOT NULL DEFAULT 0, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(restaurant_id,name)
);
CREATE TABLE IF NOT EXISTS suppliers(
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id),
 business_name VARCHAR(160) NOT NULL, city VARCHAR(100) NOT NULL DEFAULT 'Kano', is_verified BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE TABLE IF NOT EXISTS supply_requests(
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), restaurant_id UUID NOT NULL REFERENCES restaurants(id),
 supplier_id UUID REFERENCES suppliers(id), resource_name VARCHAR(160) NOT NULL,
 quantity NUMERIC(12,2) NOT NULL, unit VARCHAR(40) NOT NULL, needed_by DATE,
 status VARCHAR(30) NOT NULL DEFAULT 'open', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_restaurant ON orders(restaurant_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_menu_restaurant ON menu_items(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_supply_status ON supply_requests(status,created_at DESC);
