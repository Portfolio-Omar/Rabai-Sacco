begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('rabai-member-verification','rabai-member-verification',false,8388608,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=8388608,allowed_mime_types=array['image/jpeg','image/png','image/webp'];

create table if not exists public.rabai_member_documents(
 id uuid primary key default gen_random_uuid(),
 member_id uuid not null references public.rabai_members(id) on delete cascade,
 document_type text not null,
 object_path text not null unique,
 file_name text not null,
 content_type text not null check(content_type in ('image/jpeg','image/png','image/webp')),
 file_size bigint not null check(file_size>0 and file_size<=8388608),
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 review_note text,
 uploaded_at timestamptz not null default now(),
 reviewed_at timestamptz,
 reviewed_by uuid references auth.users(id),
 unique(member_id,document_type)
);

alter table public.rabai_member_documents drop constraint if exists rabai_member_documents_document_type_check;
delete from public.rabai_member_documents p where p.document_type='passport_photo'
 and exists(select 1 from public.rabai_member_documents s where s.member_id=p.member_id and s.document_type='selfie');
update public.rabai_member_documents set document_type='profile_photo' where document_type='selfie';
update public.rabai_member_documents set document_type='profile_photo' where document_type='passport_photo';
alter table public.rabai_member_documents add constraint rabai_member_documents_document_type_check
 check(document_type in ('profile_photo','national_id_front','national_id_back'));

alter table public.rabai_member_documents enable row level security;
drop policy if exists rabai_admin_view_member_documents on public.rabai_member_documents;
create policy rabai_admin_view_member_documents on public.rabai_member_documents for select to authenticated using(rabai_private.is_admin());
drop policy if exists rabai_admin_review_member_documents on public.rabai_member_documents;
create policy rabai_admin_review_member_documents on public.rabai_member_documents for update to authenticated using(rabai_private.is_admin()) with check(rabai_private.is_admin());
revoke all on public.rabai_member_documents from public,anon,authenticated;
grant select,update on public.rabai_member_documents to authenticated;
drop policy if exists rabai_admin_read_member_verification_objects on storage.objects;
create policy rabai_admin_read_member_verification_objects on storage.objects for select to authenticated using(bucket_id='rabai-member-verification' and rabai_private.is_admin());
drop policy if exists rabai_admin_delete_member_verification_objects on storage.objects;
create policy rabai_admin_delete_member_verification_objects on storage.objects for delete to authenticated using(bucket_id='rabai-member-verification' and rabai_private.is_admin());
commit;
