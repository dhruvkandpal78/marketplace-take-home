#!/usr/bin/env bash
# Non-root Linux x64 runner. A test run always owns a private temporary cluster.
set -euo pipefail
export NEXT_TELEMETRY_DISABLED=1
mode=${1:-demo}
case "$mode" in
demo) db=market_demo; data="$PWD/.local/demo"; export DEMO=yes ;;
test|ai|walk|mobile|shots|campaign|storefront|ask-motion|retail-details|accounts|ask-hosted|seller-draft|seller-prose) db=market_test; data=$(mktemp -d) ;;
*) exit 2 ;;
esac
bin=node_modules/@embedded-postgres/linux-x64/native/bin
if [[ ! -x "$bin/postgres" ]]; then echo 'Install optional dependencies with npm ci on Linux x64'; exit 1; fi
mkdir -p .local
if [[ "$mode" == mobile || "$mode" == test ]]; then
 export MODEL_URL=http://127.0.0.1:1
fi
export DATABASE_URL="postgres://market@127.0.0.1:5668/$db"
if [[ ! -f "$data/PG_VERSION" ]]; then
 "$bin/initdb" -D "$data" -U market -A trust -E UTF8 --locale=C >/dev/null
fi
"$bin/postgres" -D "$data" -h 127.0.0.1 -p 5668 -k '' >.local/postgres.log 2>&1 &
pg=$!
cleanup(){
 kill ${web:-} ${worker:-} 2>/dev/null || true
 if [[ -n "${web:-}" ]]; then wait "$web" || true; fi
 if [[ -n "${worker:-}" ]]; then wait "$worker" || true; fi
 kill -INT "$pg" 2>/dev/null || true
 wait "$pg" || true
 if [[ "$mode" != demo ]]; then
   node -e 'require("fs").rmSync(process.argv[1],{recursive:true,force:true})' "$data"
 fi
}
trap cleanup EXIT
sleep 1
kill -0 "$pg" || { cat .local/postgres.log; exit 1; }
node --input-type=module - "$db" <<'JS'
import pg from 'pg'
const db=process.argv[2]
const c=new pg.Client({connectionString:process.env.DATABASE_URL.replace(db,'postgres')})
await c.connect()
if(!(await c.query('select 1 from pg_database where datname=$1',[db])).rowCount)
 await c.query('create database '+db)
await c.end()
JS
node seed.mjs
if [[ "$mode" == accounts ]]; then
 node --input-type=module <<'JS'
import { pool } from './lib/db.mjs'
await pool.query("alter table users drop constraint users_role_check; alter table users add constraint users_role_check check(role in ('admin','buyer'))")
await pool.query(`
  insert into items(owner,title,description,tags,category,specs,kind,stock,price,starts,ends,floor,step,reserve,demo_private)
  select id,'Legacy private lamp','Fictional saved listing','','Home','{}','fixed',1,1000,
    now()-interval '2 days',now()-interval '1 day',100,10,0,true
  from users where email='studio@demo.test'
`)
await pool.end()
JS
 node seed.mjs
 export RELAY_HOSTED_DEMO=yes
fi
if [[ "$mode" == ask-hosted || "$mode" == seller-draft ]]; then export RELAY_HOSTED_DEMO=yes; fi
node worker.mjs &
worker=$!
node_modules/.bin/next start -H 127.0.0.1 -p 3000 &
web=$!
for attempt in {1..30}; do
 kill -0 "$web" "$worker"
 if curl -fsS http://127.0.0.1:3000/ >/dev/null 2>&1; then break; fi
 if [[ "$attempt" == 30 ]]; then
   printf '%s\n' 'Relay did not become ready on port 3000' >&2
   exit 1
 fi
 sleep 1
done
case "$mode" in
 demo) wait "$web" ;;
 test) node test.mjs ;;
 mobile) node mobile.mjs ;;
 storefront) node storefront-test.mjs ;;
 accounts) node seller-navigation-test.mjs ;;
 ask-hosted) RELAY_TEST_WEB_PID="$web" node buyer-model-test.mjs ;;
 seller-draft) RELAY_TEST_WEB_PID="$web" node seller-draft-test.mjs ;;
 seller-prose) node seller-prose-test.mjs ;;
 ask-motion) node ask-motion-test.mjs ;;
 retail-details) node retail-details-test.mjs ;;
 ai) node ai-test.mjs ;;
 campaign) node campaign-test.mjs ;;
 shots) node screens.mjs ;;
 walk) node walk.mjs --record ;;
esac
