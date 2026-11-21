-- ============================================
-- SheDidThat — Database Schema
-- Run this in your Supabase SQL Editor
-- ============================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================
-- SERVICES
-- ============================================
CREATE TABLE services (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  duration_minutes INTEGER NOT NULL DEFAULT 60,
  full_price NUMERIC(10,2) NOT NULL DEFAULT 0,
  deposit_type TEXT NOT NULL DEFAULT 'FIXED' CHECK (deposit_type IN ('PERCENTAGE', 'FIXED')),
  deposit_value NUMERIC(10,2) NOT NULL DEFAULT 175,
  has_hair_options BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  image_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================
-- HAIR OPTIONS
-- ============================================
CREATE TABLE hair_options (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  service_id UUID NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  price_delta NUMERIC(10,2) NOT NULL DEFAULT 0
);

-- ============================================
-- BOOKING REQUESTS
-- ============================================
CREATE TABLE booking_requests (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  customer_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  service_id UUID NOT NULL REFERENCES services(id),
  hair_option_id UUID REFERENCES hair_options(id),
  secondary_hair_option_id UUID REFERENCES hair_options(id),
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ NOT NULL,
  payment_choice TEXT NOT NULL DEFAULT 'DEPOSIT' CHECK (payment_choice = 'DEPOSIT'),
  amount_due NUMERIC(10,2) NOT NULL DEFAULT 175,
  total_price NUMERIC(10,2) NOT NULL DEFAULT 0,
  short_hair BOOLEAN NOT NULL DEFAULT false,
  super_short_hair BOOLEAN NOT NULL DEFAULT false,
  cluster_lashes BOOLEAN NOT NULL DEFAULT false,
  own_fibre BOOLEAN NOT NULL DEFAULT false,
  buy_own_hair BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'REQUESTED' CHECK (status IN ('REQUESTED', 'POP_UPLOADED', 'CONFIRMED', 'REJECTED', 'CANCELLED')),
  reference TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Retained for compatibility; pending requests never expire automatically.
  hold_expires_at TIMESTAMPTZ NOT NULL DEFAULT 'infinity'::timestamptz,
  CONSTRAINT booking_requests_hair_preparation_check CHECK (NOT (short_hair AND super_short_hair)),
  CONSTRAINT booking_requests_amount_due_check
    CHECK (amount_due IN (175, 275) OR (amount_due = 0 AND (own_fibre OR buy_own_hair)))
);

-- ============================================
-- PAYMENT PROOFS
-- ============================================
CREATE TABLE payment_proofs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  booking_request_id UUID NOT NULL REFERENCES booking_requests(id) ON DELETE CASCADE,
  file_url TEXT NOT NULL,
  reference_used TEXT NOT NULL,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  verification_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('PENDING', 'APPROVED', 'REJECTED')),
  review_note TEXT
);

-- ============================================
-- CONFIRMED BOOKINGS
-- ============================================
CREATE TABLE confirmed_bookings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  booking_request_id UUID NOT NULL UNIQUE REFERENCES booking_requests(id) ON DELETE CASCADE,
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Admin-controlled unavailable time blocks
CREATE TABLE availability_blocks (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (end_time > start_time)
);

-- Singleton configuration for the month shown in the public booking calendar
CREATE TABLE booking_settings (
  singleton_id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (singleton_id = 1),
  display_month DATE NOT NULL DEFAULT DATE '2026-09-01',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO booking_settings (singleton_id, display_month)
VALUES (1, DATE '2026-09-01')
ON CONFLICT (singleton_id) DO NOTHING;

-- Exactly one Supabase Auth user may own the admin area.
CREATE TABLE admin_users (
  singleton_id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (singleton_id = 1),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Admin-managed website images. The protected admin API writes these records.
CREATE TABLE site_media (
  slot_key TEXT PRIMARY KEY,
  image_url TEXT NOT NULL,
  alt_text TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE gallery_images (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  gallery_key TEXT NOT NULL CHECK (gallery_key IN ('reviews', 'client-cam')),
  image_url TEXT NOT NULL,
  alt_text TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_gallery_images_gallery_order ON gallery_images (gallery_key, sort_order, created_at);

-- Prevent overlapping confirmed bookings
CREATE OR REPLACE FUNCTION check_no_overlap()
RETURNS TRIGGER AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM confirmed_bookings
    WHERE id != NEW.id
      AND start_time < NEW.end_time
      AND end_time > NEW.start_time
  ) THEN
    RAISE EXCEPTION 'Overlapping confirmed booking exists';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER prevent_overlap
  BEFORE INSERT OR UPDATE ON confirmed_bookings
  FOR EACH ROW EXECUTE FUNCTION check_no_overlap();

CREATE OR REPLACE FUNCTION public.sync_confirmed_booking_request_status()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE public.booking_requests
  SET status = 'CONFIRMED'
  WHERE id = NEW.booking_request_id
    AND status IN ('REQUESTED', 'POP_UPLOADED');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY INVOKER SET search_path = '';

REVOKE ALL ON FUNCTION public.sync_confirmed_booking_request_status() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER sync_confirmed_booking_request_status
  AFTER INSERT ON public.confirmed_bookings
  FOR EACH ROW EXECUTE FUNCTION public.sync_confirmed_booking_request_status();

-- ============================================
-- INDEXES
-- ============================================
CREATE INDEX idx_booking_requests_status ON booking_requests(status);
CREATE INDEX idx_booking_requests_start_time ON booking_requests(start_time);
CREATE INDEX idx_confirmed_bookings_start_time ON confirmed_bookings(start_time);
CREATE INDEX idx_confirmed_bookings_end_time ON confirmed_bookings(end_time);
CREATE INDEX idx_availability_blocks_start_time ON availability_blocks(start_time);
CREATE INDEX idx_payment_proofs_booking ON payment_proofs(booking_request_id);

CREATE INDEX idx_booking_requests_pending_hold_expires_at ON booking_requests(status, hold_expires_at)
  WHERE status IN ('REQUESTED', 'POP_UPLOADED');
-- ============================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================
ALTER TABLE services ENABLE ROW LEVEL SECURITY;
ALTER TABLE hair_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_proofs ENABLE ROW LEVEL SECURITY;
ALTER TABLE confirmed_bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE availability_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_users ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE admin_users FROM anon, authenticated;
REVOKE ALL ON TABLE booking_settings FROM anon, authenticated;
ALTER TABLE site_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE gallery_images ENABLE ROW LEVEL SECURITY;
REVOKE INSERT, UPDATE, DELETE ON TABLE site_media FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE gallery_images FROM anon, authenticated;

-- Public read for services and hair_options
CREATE POLICY "Public can read services" ON services FOR SELECT USING (true);
CREATE POLICY "Public can read hair_options" ON hair_options FOR SELECT USING (true);
CREATE POLICY "Public can read site media" ON site_media FOR SELECT USING (true);
CREATE POLICY "Public can read gallery images" ON gallery_images FOR SELECT USING (true);

-- All customer, booking, proof, and admin records are server-only. The service
-- role bypasses RLS and therefore must never be exposed to the browser.

-- ============================================
-- SEED DATA — Sample Services
-- ============================================
INSERT INTO services (name, description, duration_minutes, full_price, deposit_type, deposit_value, has_hair_options) VALUES
  ('Crochet Afros', 'A textured crochet afro with a natural-looking, confident finish.', 90, 650, 'FIXED', 175, true),
  ('Ocean Curls', 'Soft, flowing crochet curls available in a selection of beautiful colours.', 150, 750, 'FIXED', 175, true),
  ('Ruby Curls', 'Soft, voluminous crochet curls in a warm brownie colour.', 150, 700, 'FIXED', 175, true);

-- Seed hair options for services that have them
INSERT INTO hair_options (service_id, name, price_delta)
SELECT id, 'Bring Your Own Hair', 0 FROM services WHERE name = 'Crochet Afros'
UNION ALL
SELECT id, 'Salon Synthetic Hair', 150 FROM services WHERE name = 'Crochet Afros'
UNION ALL
SELECT id, 'Salon Human Hair', 400 FROM services WHERE name = 'Crochet Afros'
UNION ALL
SELECT id, 'Not Sure / Consult Me', 0 FROM services WHERE name = 'Crochet Afros';

INSERT INTO hair_options (service_id, name, price_delta)
SELECT services.id, colours.name, 0
FROM services
CROSS JOIN (VALUES ('Blondie'), ('Brownie'), ('Goldie'), ('Black'), ('Ginger'), ('Mrs Copper'), ('Ariel'), ('Snowflake')) AS colours(name)
WHERE services.name = 'Ocean Curls';

INSERT INTO hair_options (service_id, name, price_delta)
SELECT id, 'Brownie', 0 FROM services WHERE name = 'Ruby Curls';

INSERT INTO site_media (slot_key, image_url, alt_text) VALUES
  ('brand.logo', '/images/logo.png', 'Website logo'),
  ('homepage.hero', '/images/hero.jpg', 'Homepage hero'),
  ('homepage.about', '/images/blondehomepage.jpeg', 'Homepage about image'),
  ('product.ocean-curls.blondie', '/images/Ocean Curls Blondie.jpeg', 'Ocean Curls Blondie'),
  ('product.ocean-curls.brownie', '/images/Ocean Curls Brownie.jpeg', 'Ocean Curls Brownie'),
  ('product.ocean-curls.goldie', '/images/Ocean Curls Goldie.jpeg', 'Ocean Curls Goldie'),
  ('product.ocean-curls.black', '/images/Ocean Curls Black.jpeg', 'Ocean Curls Black'),
  ('product.ocean-curls.ginger', '/images/Ocean Curls Ginger.jpeg', 'Ocean Curls Ginger'),
  ('product.ocean-curls.mrs-copper', '/images/Ocean Curls Mrs Copper.png', 'Mrs Copper: A warm mix of ginger and brownie tones.'),
  ('product.ocean-curls.ariel', '/images/Ocean Curls Ariel.png', 'Ocean Curls Ariel'),
  ('product.ocean-curls.snowflake', '/images/Ocean Curls Snowflake.png', 'Ocean Curls Snowflake'),
  ('product.ruby-curls.brownie', '/images/Ruby Curls Brownie.png', 'Ruby Curls Brownie'),
  ('product.crochet-afro.brownie', '/images/brownie.jpg', 'Brownie Afro'),
  ('product.crochet-afro.black', '/images/black afro.jpg', 'Black Afro'),
  ('product.crochet-afro.goldie', '/images/goldie.jpg', 'Goldie Afro'),
  ('booking.cluster-lashes-1', '/images/cluster-lashes-1.png', 'Cluster lashes example 1'),
  ('booking.cluster-lashes-2', '/images/cluster-lashes-2.png', 'Cluster lashes example 2')
ON CONFLICT (slot_key) DO NOTHING;

-- ============================================
-- STORAGE BUCKET
-- ============================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('site-media', 'site-media', true)
ON CONFLICT (id) DO UPDATE SET public = true;

-- Run this separately or via Supabase dashboard:
-- Create a private bucket called "payment-proofs"
-- INSERT INTO storage.buckets (id, name, public) VALUES ('payment-proofs', 'payment-proofs', false);
-- The site-media bucket is created by the migration and is public for website display.

