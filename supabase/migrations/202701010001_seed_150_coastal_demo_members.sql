-- Insert 150 synthetic Kenyan Coast member records into the live member register.
-- Synthetic identity numbers are deliberately marked internally; they are not verified identities.
-- Safe to rerun: membership numbers are stable and existing rows are left untouched.
begin;

with given_names as (
  select array[
    'Amina','Fatuma','Halima','Zainab','Mariam','Saida','Khadija','Mwanaisha','Rukia','Rahma',
    'Hawa','Sakina','Nuru','Subira','Jamila','Asiya','Mwanajuma','Rehema','Nasra','Zuwena',
    'Ali','Hassan','Mohamed','Salim','Juma','Hamisi','Bakari','Rashid','Omar','Abdalla',
    'Kassim','Musa','Yusuf','Said','Hussein','Mbarak','Swaleh','Athman','Ramadhan','Bakar'
  ]::text[] as names
), family_names as (
  select array[
    'Chai','Mwarandu','Kazungu','Mwakio','Mwakideu','Mwangome','Baya','Masha','Kenga','Munyoki',
    'Kombe','Mwamunga','Jefwa','Mwakisu','Mwakisunga','Mwatela','Mwakalinga','Mwashumbe','Mwakirunge','Mwaruwa',
    'Bakari','Mwinyi','Omar','Hemed','Juma','Suleiman','Khamis','Bwana','Mzee','Mbarak',
    'Mwatela','Mwakio','Mwakazi','Mwakima','Mwakirunge','Mwakiseme','Mwakimako','Mwangala','Mwakisale','Mwakafunga'
  ]::text[] as names
), villages as (
  select array[
    'Rabai','Kambe','Kisurutini','Mwele','Mikahani','Bengo','Mwakirunge','Kaloleni','Mazeras','Mariakani',
    'Kisauni','Bamburi','Mtwapa','Shanzu','Mnarani','Kilifi','Tezo','Matsangoni','Watamu','Ganze',
    'Vitengeni','Mtwapa','Majaoni','Mikindani','Likoni','Tudor','Majengo','Ganjoni','Mkomani','Takaungu'
  ]::text[] as names
)
insert into public.rabai_members
  (member_no, full_name, phone, national_id, village, joined_on, status, notes, is_demo)
select
  'RBS-2027-' || lpad(g.i::text, 4, '0'),
  given_names.names[((g.i - 1) % array_length(given_names.names,1)) + 1] || ' ' ||
  family_names.names[(((g.i - 1) * 13 + floor((g.i - 1) / 40)::int * 7) % array_length(family_names.names,1)) + 1],
  '079900' || lpad(g.i::text, 4, '0'),
  (98000000 + g.i)::text,
  villages.names[((g.i * 3 - 1) % array_length(villages.names,1)) + 1],
  current_date - ((g.i * 3) % 240),
  'active',
  'Synthetic training record. National ID and contact number are fictional and not verified.',
  true
from generate_series(1,150) as g(i)
cross join given_names
cross join family_names
cross join villages
where not exists (
  select 1 from public.rabai_members m
  where m.member_no = 'RBS-2027-' || lpad(g.i::text, 4, '0')
);

commit;
