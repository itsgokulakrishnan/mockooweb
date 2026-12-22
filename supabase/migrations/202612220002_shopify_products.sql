set search_path=mockoo,pg_catalog;
create table shopify_connections(
 workspace_id uuid not null references workspaces on delete cascade,
 shop_domain text not null,
 encrypted_tokens text not null,
 scopes text[] not null default '{}',
 modified timestamptz not null default clock_timestamp(),
 primary key(workspace_id,shop_domain)
);
alter table shopify_connections enable row level security;
create policy shopify_connections_read on shopify_connections for select using(member_role(workspace_id) in ('owner','editor'));
create policy shopify_connections_write on shopify_connections for all using(member_role(workspace_id)='owner');
grant select,insert,update,delete on shopify_connections to mockoo_app;

create table shopify_oauth_states(
 state_hash text primary key check(length(state_hash)=64),
 workspace_id uuid not null references workspaces on delete cascade,
 user_id uuid not null references users on delete cascade,
 origin text not null,
 shop_domain text not null,
 created_at timestamptz not null default clock_timestamp()
);
alter table shopify_oauth_states enable row level security;
create policy shopify_oauth_states_read on shopify_oauth_states for select using(member_role(workspace_id)='owner');
create policy shopify_oauth_states_write on shopify_oauth_states for all using(member_role(workspace_id)='owner');
grant select,insert,delete on shopify_oauth_states to mockoo_app;

create function consume_shopify_oauth_state(state text)
returns table(workspace_id uuid,user_id uuid,origin text,shop_domain text)
language plpgsql security definer set search_path=mockoo,pg_catalog as $$
begin
 return query delete from shopify_oauth_states s
 where s.state_hash=state and s.created_at>clock_timestamp()-interval '10 minutes'
 returning s.workspace_id,s.user_id,s.origin,s.shop_domain;
 delete from shopify_oauth_states where created_at<=clock_timestamp()-interval '10 minutes';
end$$;
revoke all on function consume_shopify_oauth_state(text) from public;
grant execute on function consume_shopify_oauth_state(text) to mockoo_app;

create table shopify_product_links(
 workspace_id uuid not null references workspaces on delete cascade,
 shop_domain text not null,
 artwork_id text not null,
 product_gid text not null,
 handle text not null,
 status text not null check(status in ('created','partial')),
 error text,
 created_at timestamptz not null default clock_timestamp(),
 primary key(workspace_id,shop_domain,artwork_id),
 unique(workspace_id,shop_domain,handle)
);
alter table shopify_product_links enable row level security;
create policy shopify_product_links_read on shopify_product_links for select using(member_role(workspace_id) in ('owner','editor'));
create policy shopify_product_links_write on shopify_product_links for all using(member_role(workspace_id) in ('owner','editor'));
grant select,insert,update,delete on shopify_product_links to mockoo_app;
reset search_path;
