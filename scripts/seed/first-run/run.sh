#!/bin/sh
set -eu
cd /seed/first-run
umask 077
sql() { psql -X -qAt -v ON_ERROR_STOP=1 -d "fashion_$1" -c "$2"; }
pending() {
    state=$(sql "$1" "SELECT to_regnamespace('fashionhub_demo') IS NOT NULL AND to_regclass('fashionhub_demo.completed') IS NULL") || exit 1
    [ "$state" = t ]
}
apply() { psql -X -q -v ON_ERROR_STOP=1 -d "fashion_$1" -f "$2"; }

if [ "$(sql catalog "SELECT to_regnamespace('fashionhub_demo') IS NULL")" = t ]; then
    echo "Existing or demo-disabled installation. Skipping."
    exit 0
fi
ready=true
for db in auth catalog order notification; do
    if pending "$db"; then
        ready=false
        break
    fi
done
if $ready; then echo "Demo already initialized."; exit 0; fi
echo "Waiting for migrations..."
wait_for() {
    tries=0
    until [ "$(sql "$1" "SELECT to_regclass('public.$2') IS NOT NULL")" = t ]; do
        tries=$((tries+1))
        if [ "$tries" -ge 90 ]; then echo "Missing $1.$2" >&2; exit 1; fi
        sleep 2
    done
}
wait_for auth qr_login_challenges
wait_for catalog weekly_rank_refresh
wait_for order idx_completed_order_window
wait_for notification visible_in_app_notifications

# A restored database can contain business records even on a new Docker volume.
for pair in auth:users catalog:products order:orders notification:notifications; do
    db=${pair%:*}
    table=${pair#*:}
    if pending "$db"; then
        filter=""
        if [ "$db" = auth ]; then filter="WHERE role <> 'ADMIN'"; fi
        populated=$(sql "$db" "SELECT EXISTS (SELECT FROM $table $filter)")
        if [ "$populated" = t ]; then
            echo "Business records found in $db. Skipping demo."
            exit 0
        fi
    fi
done

if pending auth; then
    # Keep random credentials off Git, logs and command lines. Reuse on retry.
    for role in customer admin; do
        if [ "$role" = admin ] && [ -n "$ADMIN_EMAIL" ]; then continue; fi
        if [ ! -s "/credentials/$role" ]; then
            cat /proc/sys/kernel/random/uuid > "/credentials/$role"
        fi
    done
    export CUSTOMER_PASS="$(cat /credentials/customer)"
    export ADMIN_PASS=""
    if [ -z "$ADMIN_EMAIL" ]; then export ADMIN_PASS="$(cat /credentials/admin)"; fi
    apply auth auth.sql
    unset CUSTOMER_PASS ADMIN_PASS
fi
if pending catalog; then
    apply catalog catalog.sql
fi
if pending order; then
    sql catalog "COPY fashionhub_demo.lines TO STDOUT CSV" > /tmp/lines.csv
    apply order orders.sql
fi
if pending notification; then apply notification notifications.sql; fi
echo "FashionHub demo initialized."
