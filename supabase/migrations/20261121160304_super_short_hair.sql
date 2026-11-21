BEGIN;

ALTER TABLE public.booking_requests
  ADD COLUMN super_short_hair BOOLEAN NOT NULL DEFAULT false,
  ADD CONSTRAINT booking_requests_hair_preparation_check
    CHECK (NOT (short_hair AND super_short_hair));

COMMIT;
