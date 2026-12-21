-- Adds the mandatory "shop photo" column used by:
--   backend/src/routes/vendor.ts          GET/POST /:vendorId/shop-image
--   backend/src/routes/manager-routes.ts  approveVendorHandler (blocks approval if missing)
--   backend/src/routes/customer.ts        /vendors/search and /vendors/:id (selects vendor.*)
--
-- Safe to run multiple times (IF NOT EXISTS).

ALTER TABLE public.vendor
  ADD COLUMN IF NOT EXISTS shop_image_url text;
