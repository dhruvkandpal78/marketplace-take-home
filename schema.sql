create table if not exists users(id serial primary key,email text unique not null,password text not null,role text not null default 'buyer' check(role in ('admin','buyer','seller')));
-- Upgrade existing demo databases without rewriting their users.
alter table users drop constraint if exists users_role_check;
alter table users add constraint users_role_check check(role in ('admin','buyer','seller'));
create table if not exists sessions(token text primary key,uid int references users not null,expires timestamptz default now()+interval '7 days');
create table if not exists items(
id serial primary key, owner int references users not null, title text not null, description text not null, category text not null,tags text not null,specs jsonb not null,
kind text not null check(kind in ('fixed','auction','hybrid')), price int check(price>0),stock int not null check(stock>=0),
starts timestamptz not null, ends timestamptz not null check(ends>starts), floor int not null check(floor>0),step int not null check(step>0),reserve int not null check(reserve>=0),
outcome text check(outcome in ('sold','no sale','bought')),version int not null default 1,
check((kind='auction')=(price is null)),check(kind='fixed' or stock<=1));
create index if not exists due on items(ends) where outcome is null and kind!='fixed';
create table if not exists bids(id serial primary key, auction_id int not null references items, buyer int not null references users,amount_minor int not null check(amount_minor>0),placed timestamptz not null,unique(auction_id,amount_minor));
create table if not exists orders(id serial primary key,buyer int not null references users,item int not null references items,title text not null,amount int not null check(amount>0),won boolean not null,paid boolean not null,created timestamptz default now());
create unique index if not exists one_win on orders(item) where won;

create table if not exists bid_receipts (
  buyer int not null references users,
  auction_id int not null references items,
  request_key varchar(128) not null,
  bid_id int not null unique references bids,
  result jsonb not null check (jsonb_typeof(result) = 'object'),
  primary key (buyer, auction_id, request_key)
);

create table if not exists demo_upgrades (key text primary key);

alter table orders add column if not exists listing_color text;
alter table orders add column if not exists listing_category text;

alter table items add column if not exists demo_private boolean not null default false;
create index if not exists items_owner on items(owner);
