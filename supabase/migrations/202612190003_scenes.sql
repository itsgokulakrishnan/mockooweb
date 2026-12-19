set search_path=mockoo,pg_catalog;
create table scenes(
 workspace_id uuid not null references workspaces on delete cascade,
 id text not null,
 data jsonb not null check(jsonb_typeof(data)='object' and jsonb_typeof(data->'zones')='array'),
 modified timestamptz not null default clock_timestamp(),
 deleted boolean not null default false,
 file_id text generated always as(data->>'file') stored not null,
 thumbnail_id text generated always as(data->>'thumbnail') stored not null,
 primary key(workspace_id,id),
 foreign key(workspace_id,file_id) references files,
 foreign key(workspace_id,thumbnail_id) references files
);
create index on scenes(workspace_id,modified desc,id) where not deleted;
alter table scenes enable row level security;
create policy scenes_read on scenes for select using(member_role(workspace_id) is not null);
create policy scenes_insert on scenes for insert with check(member_role(workspace_id) in ('owner','editor'));
create policy scenes_update on scenes for update using(member_role(workspace_id) in ('owner','editor'));
grant select,insert,update on scenes to mockoo_app;
reset search_path;
