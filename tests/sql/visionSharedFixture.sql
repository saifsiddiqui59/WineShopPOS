-- Extra fixture for vision_shared_library_v1, applied after visionPhotosFixture.sql and the
-- photo migration: product identity columns and a third shop. No hosted data.
alter table public.products add column barcode text, add column brand text, add column size_ml integer, add column active boolean default true;
insert into public.shops values ('00000000-0000-0000-0000-0000000000c1');
update public.products set barcode = '8901234567890', brand = 'Kingfisher', size_ml = 650 where id = '00000000-0000-0000-0000-00000000f001';
update public.products set barcode = '890-1234-567890', brand = 'KF', size_ml = 650 where id = '00000000-0000-0000-0000-00000000f002';
insert into public.products(id, shop_id, product_name, barcode, brand, size_ml) values
  ('00000000-0000-0000-0000-00000000f003', '00000000-0000-0000-0000-0000000000c1', 'Royal Stag Deluxe', '', 'Royal Stag', 750),
  ('00000000-0000-0000-0000-00000000f004', '00000000-0000-0000-0000-0000000000a1', 'Royal Stag Deluxe', null, 'Royal Stag', 750),
  ('00000000-0000-0000-0000-00000000f005', '00000000-0000-0000-0000-0000000000a1', 'Royal Stag Deluxe', null, 'Royal Stag', 180);
