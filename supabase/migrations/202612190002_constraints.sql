set search_path=mockoo,pg_catalog;

create index artwork_filters on artworks using gin(data jsonb_path_ops) where not deleted;
create index template_filters on templates using gin(data jsonb_path_ops) where not deleted;
create index output_filters on outputs using gin(data jsonb_path_ops) where not deleted;
create index product_filters on products using gin(data jsonb_path_ops) where not deleted;
create index on asset_links(workspace_id,artwork_id);
create index on asset_links(workspace_id,template_id);
create index on asset_links(workspace_id,output_id);
create index on outputs(workspace_id,(data->>'createdAt') desc) where not deleted;
create index on templates(workspace_id,(data->>'createdAt') desc) where not deleted;

alter table artworks add preview_id text generated always as (data->>'preview') stored,
 add foreign key(workspace_id,preview_id) references files;
alter table versions add original_id text generated always as (coalesce(data->>'original',data->>'file')) stored,
 add foreign key(workspace_id,original_id) references files;
revoke update,delete on versions from mockoo_app;

-- Missing imports may have history without a surviving asset.
alter table jobs add artwork_id text,add template_id text,
 add foreign key(workspace_id,artwork_id) references artworks,
 add foreign key(workspace_id,template_id) references templates;
create function link_job() returns trigger language plpgsql set search_path=mockoo,pg_catalog as $$
begin
 select id into new.artwork_id from artworks where workspace_id=new.workspace_id and id=new.data->>'artworkId';
 select id into new.template_id from templates where workspace_id=new.workspace_id and id=new.data->>'templateId';
 return new;
end$$;
create trigger job_sources before insert or update on jobs for each row execute function link_job();
update jobs set data=data;
create index on jobs(workspace_id,artwork_id);
create index on jobs(workspace_id,template_id);
revoke all on function link_job() from public;

create policy defaults_insert on preferences as restrictive for insert with check(id<>'mockoo.settings.v1' or member_role(workspace_id)='owner');
create policy defaults_update on preferences as restrictive for update using(id<>'mockoo.settings.v1' or member_role(workspace_id)='owner');
reset search_path;
