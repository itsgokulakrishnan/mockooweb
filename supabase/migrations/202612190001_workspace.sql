create schema mockoo;
revoke all on schema mockoo from public;
create role mockoo_app nologin nobypassrls;
grant mockoo_app to current_user;
grant usage on schema mockoo to mockoo_app;
set search_path = mockoo, pg_catalog;

create function actor() returns uuid language sql stable as
$$select nullif(current_setting('mockoo.actor',true),'')::uuid$$;
create table users(id uuid primary key, created_at timestamptz not null default now());
create table workspaces(id uuid primary key default gen_random_uuid(), name text not null check(length(trim(name)) between 1 and 60), owner_id uuid not null unique references users);
create table memberships(workspace_id uuid references workspaces on delete cascade,user_id uuid references users on delete cascade,
 role text not null check(role in ('owner','editor','viewer')), primary key(workspace_id,user_id));
create index membership_user on memberships(user_id,workspace_id);
create function member_role(w uuid) returns text stable language sql security definer set search_path=mockoo,pg_catalog as
$$select role from memberships where workspace_id=w and user_id=actor()$$;
create function bootstrap() returns uuid language plpgsql security definer set search_path=mockoo,pg_catalog as $$
declare w uuid;
begin
 insert into users values(actor()) on conflict do nothing;
 insert into workspaces(name,owner_id) values('Mockoo',actor()) on conflict do nothing;
 select id into w from workspaces where owner_id=actor();
 insert into memberships values(w,actor(),'owner') on conflict do nothing;
 return w;
end$$;
alter table users enable row level security;
alter table workspaces enable row level security;
alter table memberships enable row level security;
create policy self_read on users for select using(id=actor());
create policy own_membership on memberships for select using(user_id=actor());
create policy workspace_read on workspaces for select using(member_role(id) is not null);
create policy workspace_edit on workspaces for update using(member_role(id)='owner');
grant select on users,workspaces,memberships to mockoo_app;
grant update(name) on workspaces to mockoo_app;

create table categories(name text primary key);
insert into categories values ('Living Room'),('Bedroom'),('Office'),('Gallery Wall'),('Canvas'),('Product Display');
grant select on categories to mockoo_app;
do $$
declare t text;
begin
 foreach t in array array['files','templates','smart_objects','artworks','collections','projects','outputs','drafts','jobs','stores','products','integrations','preferences','user_preferences','versions'] loop
 execute format('create table %I(workspace_id uuid not null references workspaces on delete cascade,id text not null, data jsonb not null check(jsonb_typeof(data)=''object''), modified timestamptz not null default clock_timestamp(), deleted boolean not null default false, primary key(workspace_id,id))',t);
 execute format('create index on %I(workspace_id,modified desc,id) where not deleted',t);
 execute format('alter table %I enable row level security',t);
 execute format('create policy read_member on %I for select using(member_role(workspace_id) is not null)',t);
 execute format('create policy write_member on %I for all using(member_role(workspace_id) in (''owner'',''editor''))',t);
 execute format('grant select,insert,update,delete on %I to mockoo_app',t);
 end loop;
end$$;
create policy personal on user_preferences as restrictive using ((data->>'user')=actor()::text);
create policy owners on integrations as restrictive for insert with check (member_role(workspace_id)='owner');
create policy owner_update on integrations as restrictive for update using(member_role(workspace_id)='owner');
create policy owner_delete on integrations as restrictive for delete using(member_role(workspace_id)='owner');
create unique index unique_artwork on artworks(workspace_id,(data->>'hash')) where not deleted;
create unique index unique_project on projects(workspace_id,lower(data->>'name')) where not deleted;
create unique index unique_collection on collections(workspace_id,(data->>'kind'),lower(data->>'name')) where not deleted;
alter table templates add category text generated always as (data->>'category') stored references categories;
alter table templates add file_id text generated always as (data->>'file') stored,add foreign key(workspace_id,file_id) references files;
alter table artworks add file_id text generated always as (data->>'original') stored,add foreign key(workspace_id,file_id) references files;
alter table smart_objects add template_id text generated always as(data->>'templateId') stored not null,add foreign key(workspace_id,template_id) references templates;
alter table products add store_id text generated always as(data->>'storeDomain') stored not null,add foreign key(workspace_id,store_id) references stores;
alter table outputs add project_id text generated always as(data->>'projectId') stored,
 add template_id text generated always as(data->>'templateId') stored,
 add artwork_id text generated always as(data->>'artworkId') stored,
 add file_id text generated always as(data->>'file') stored not null,
 add foreign key(workspace_id,project_id) references projects,
 add foreign key(workspace_id,template_id) references templates,
 add foreign key(workspace_id,artwork_id) references artworks,
 add foreign key(workspace_id,file_id) references files;
create index on outputs(workspace_id,project_id);
create index on outputs(workspace_id,template_id);
create index on outputs(workspace_id,artwork_id);
create index on products(workspace_id,store_id);
create index on smart_objects(workspace_id,template_id);
create index on jobs(workspace_id,(data->>'status'));
create index on templates(workspace_id,category);
create table asset_links(
 workspace_id uuid not null,project_id text,collection_id text,artwork_id text,template_id text,output_id text,
 check(num_nonnulls(project_id,collection_id)=1 and num_nonnulls(artwork_id,template_id,output_id)=1),
 foreign key(workspace_id,project_id) references projects,
 foreign key(workspace_id,collection_id) references collections,
 foreign key(workspace_id,artwork_id) references artworks,
 foreign key(workspace_id,template_id) references templates,
 foreign key(workspace_id,output_id) references outputs);
create index on asset_links(workspace_id,project_id);
create index on asset_links(workspace_id,collection_id);
alter table asset_links enable row level security;
create policy links_read on asset_links for select using(member_role(workspace_id) is not null);
create policy links_write on asset_links for all using(member_role(workspace_id) in ('owner','editor'));
grant select,insert,delete on asset_links to mockoo_app;
create table render_history(workspace_id uuid not null,job_id text not null,recorded_at timestamptz default clock_timestamp(),data jsonb not null,foreign key(workspace_id,job_id) references jobs);
create index on render_history(workspace_id,job_id,recorded_at desc);
alter table render_history enable row level security;
create policy history_read on render_history for select using(member_role(workspace_id) is not null);
create policy history_write on render_history for insert with check(member_role(workspace_id) in ('owner','editor'));
grant select,insert on render_history to mockoo_app;
create function record_job() returns trigger language plpgsql as $$
begin
 if tg_op='INSERT' or old.data->>'status' is distinct from new.data->>'status' then
 insert into mockoo.render_history(workspace_id,job_id,data) values(new.workspace_id,new.id,new.data);
 end if;
 return new;
end$$;
create trigger job_event after insert or update on jobs for each row execute function record_job();
revoke all on all functions in schema mockoo from public;
grant execute on all functions in schema mockoo to mockoo_app;
reset search_path;
