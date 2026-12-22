set search_path=mockoo,pg_catalog;
create table drive_connections(
 workspace_id uuid primary key references workspaces on delete cascade,
 encrypted_tokens text not null,
 email text not null,
 modified timestamptz not null default clock_timestamp()
);
alter table drive_connections enable row level security;
create policy drive_connections_read on drive_connections for select using(member_role(workspace_id)='owner');
create policy drive_connections_write on drive_connections for all using(member_role(workspace_id)='owner');
grant select,insert,update,delete on drive_connections to mockoo_app;

create table drive_oauth_states(
 state_hash text primary key check(length(state_hash)=64),
 workspace_id uuid not null references workspaces on delete cascade,
 user_id uuid not null references users on delete cascade,
 origin text not null,
 created_at timestamptz not null default clock_timestamp()
);
alter table drive_oauth_states enable row level security;
create policy drive_oauth_states_read on drive_oauth_states for select using(member_role(workspace_id)='owner');
create policy drive_oauth_states_write on drive_oauth_states for all using(member_role(workspace_id)='owner');
grant select,insert,delete on drive_oauth_states to mockoo_app;

create function consume_drive_oauth_state(state text)
returns table(workspace_id uuid,user_id uuid,origin text)
language plpgsql security definer set search_path=mockoo,pg_catalog as $$
begin
 return query delete from drive_oauth_states s
 where s.state_hash=state and s.created_at>clock_timestamp()-interval '10 minutes'
 returning s.workspace_id,s.user_id,s.origin;
 delete from drive_oauth_states where created_at<=clock_timestamp()-interval '10 minutes';
end$$;
revoke all on function consume_drive_oauth_state(text) from public;
grant execute on function consume_drive_oauth_state(text) to mockoo_app;
reset search_path;
