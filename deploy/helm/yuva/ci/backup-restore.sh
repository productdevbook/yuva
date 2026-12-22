#!/usr/bin/env bash
# The commands of "Kubernetes (Helm)" in docs/operations.md; a change to one changes the other.
set -euo pipefail

work="$(mktemp -d)"
forward=
cleanup() {
  [[ -z "$forward" ]] || kill "$forward" 2>/dev/null || true
  rm -rf "$work"
}
trap cleanup EXIT
cd "$work"

# The restore deletes the database and the attachments of the release: its own kubeconfig of the
# kind cluster keeps a switched context from redirecting it.
kind get kubeconfig --name yuva > kubeconfig
export KUBECONFIG="$work/kubeconfig"

pgtools_pod() {
  kubectl -n yuva apply -f - <<'EOF'
apiVersion: v1
kind: Pod
metadata:
  name: yuva-pgtools
spec:
  restartPolicy: Never
  containers:
    - name: pgtools
      image: postgres:18
      command: [sleep, infinity]
      env:
        - name: YUVA_DATABASE_URL
          valueFrom:
            secretKeyRef:
              name: yuva
              key: YUVA_DATABASE_URL
EOF
  kubectl -n yuva wait --for=condition=Ready pod/yuva-pgtools --timeout=5m
}

files_pod() {
  kubectl -n yuva apply -f - <<'EOF'
apiVersion: v1
kind: Pod
metadata:
  name: yuva-files
spec:
  restartPolicy: Never
  securityContext:
    runAsUser: 65532
    runAsGroup: 65532
  containers:
    - name: files
      image: alpine
      command: [sleep, infinity]
      volumeMounts:
        - name: attachments
          mountPath: /data
  volumes:
    - name: attachments
      persistentVolumeClaim:
        claimName: yuva-attachments
EOF
  kubectl -n yuva wait --for=condition=Ready pod/yuva-files --timeout=5m
}

sql() {
  kubectl -n yuva exec yuva-pgtools -- sh -c 'psql -v ON_ERROR_STOP=1 -At -c "$0" "$YUVA_DATABASE_URL"' "$1"
}

echo "== markers"
pgtools_pod
sql "CREATE TABLE backup_marker (value text NOT NULL); INSERT INTO backup_marker VALUES ('row')"
kubectl -n yuva delete pod yuva-pgtools --now
files_pod
kubectl -n yuva exec yuva-files -- sh -c 'echo file > /data/backup-marker'
kubectl -n yuva delete pod yuva-files --now

echo "== back up the database"
dump="yuva-$(date +%F).dump"
pgtools_pod
kubectl -n yuva exec yuva-pgtools -- sh -c 'pg_dump -Fc "$YUVA_DATABASE_URL"' > "$dump"
kubectl -n yuva delete pod yuva-pgtools --now

echo "== back up the attachments"
archive="yuva-attachments-$(date +%F).tgz"
NODE=$(kubectl -n yuva get pod -l app.kubernetes.io/instance=yuva -o jsonpath='{.items[0].spec.nodeName}')
kubectl -n yuva apply -f - <<EOF
apiVersion: v1
kind: Pod
metadata:
  name: yuva-files
spec:
  nodeName: $NODE
  restartPolicy: Never
  securityContext:
    runAsUser: 65532
    runAsGroup: 65532
  containers:
    - name: files
      image: alpine
      command: [sleep, infinity]
      volumeMounts:
        - name: attachments
          mountPath: /data
          readOnly: true
  volumes:
    - name: attachments
      persistentVolumeClaim:
        claimName: yuva-attachments
EOF
kubectl -n yuva wait --for=condition=Ready pod/yuva-files --timeout=5m
kubectl -n yuva exec yuva-files -- tar czf - -C /data --exclude ./lost+found . > "$archive"
kubectl -n yuva delete pod yuva-files --now

echo "== delete the markers"
pgtools_pod
sql "DELETE FROM backup_marker"
left="$(sql "SELECT count(*) FROM backup_marker")"
[[ "$left" == 0 ]]
kubectl -n yuva delete pod yuva-pgtools --now
files_pod
kubectl -n yuva exec yuva-files -- sh -c 'rm /data/backup-marker && test ! -e /data/backup-marker'
kubectl -n yuva delete pod yuva-files --now

echo "== stop the server"
kubectl -n yuva scale deploy/yuva --replicas=0
kubectl -n yuva wait --for=delete pod -l app.kubernetes.io/instance=yuva --timeout=2m

echo "== restore the database"
pgtools_pod
kubectl -n yuva exec yuva-pgtools -- sh -c \
  'psql -v ON_ERROR_STOP=1 -c "DROP SCHEMA public CASCADE" -c "CREATE SCHEMA public" "$YUVA_DATABASE_URL"'
kubectl -n yuva exec -i yuva-pgtools -- sh -c \
  'pg_restore --no-owner -d "$YUVA_DATABASE_URL"' < "$dump"
kubectl -n yuva delete pod yuva-pgtools --now

echo "== restore the attachments"
files_pod
kubectl -n yuva exec -i yuva-files -- sh -c \
  'find /data -mindepth 1 -maxdepth 1 ! -name lost+found -exec rm -rf {} + && tar xzf - -C /data' \
  < "$archive"
kubectl -n yuva delete pod yuva-files --now

echo "== start the server"
kubectl -n yuva scale deploy/yuva --replicas=1
kubectl -n yuva rollout status deploy/yuva --timeout=10m

echo "== check the markers and /readyz"
pgtools_pod
row="$(sql "SELECT value FROM backup_marker")"
[[ "$row" == row ]] || { echo "::error::the marker row is '$row' after the restore" >&2; exit 1; }
kubectl -n yuva delete pod yuva-pgtools --now
files_pod
content="$(kubectl -n yuva exec yuva-files -- cat /data/backup-marker)"
[[ "$content" == file ]] || { echo "::error::the marker file is '$content' after the restore" >&2; exit 1; }
kubectl -n yuva delete pod yuva-files --now

kubectl -n yuva port-forward svc/yuva 18081:80 > /dev/null &
forward=$!
code=
for _ in $(seq 1 30); do
  code="$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:18081/readyz || true)"
  [[ "$code" == 200 ]] && break
  sleep 1
done
[[ "$code" == 200 ]] || { echo "::error::/readyz answered $code after the restore" >&2; exit 1; }
echo "backup and restore passed"
