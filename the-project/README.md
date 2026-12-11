## Todo app

```
browser ──► Gateway ──┬── /api/... ──► todo-backend (Express) ──► Postgres
                      └── /...     ──► todo-app (React, served by nginx)

todo-backend ──► NATS ──► broadcaster (6 replicas) ──► Discord
```

- `todo-app`: React frontend, built with Vite and served by nginx.
- `todo-backend`: todo API, random image cache (on a PVC) and health checks. `PUT /todos/<id>` with `{"done": true}` marks a todo done.
- `postgres-ss`: Postgres StatefulSet.
- `random-wiki-todo`: CronJob that adds a "Read <random Wikipedia article>" todo every hour.
- `broadcaster`: sends a Discord message when a todo is created or updated. It subscribes to NATS with a queue group, so each message is sent only once.

### Broadcaster setup

NATS and the Discord webhook are not in the kustomization, set them up by hand:

```sh
helm upgrade --install my-nats nats/nats --namespace nats --create-namespace
kubectl create secret generic discord-webhook --from-literal=DISCORD_WEBHOOK_URL='<url>' -n project
```

### Probes

- todo-backend **readiness** (`/readyz`): fails when the database is unreachable.
- todo-backend **liveness** (`/livez`): fails after "break the app" is pressed, so the container is restarted.

### Deployment

Every push that touches `the-project/` runs the [GitHub Actions workflow](../.github/workflows/the-project.yaml), which builds the images and deploys with [Kustomize](kustomization.yaml). `main` deploys to the `project` namespace, other branches to a namespace named after the branch. Deleting a branch deletes its namespace.

Manual deploy:

```sh
kubectl apply -k the-project
kubectl get gateway -n project   # open http://<ADDRESS>/
```

## Logging

Backend logs every posted todo (`Created todo` / `Rejected todo`). Logs go to Loki and are viewed in Grafana:

```sh
helm install kube-prometheus-stack prometheus-community/kube-prometheus-stack -n prometheus --create-namespace
helm install loki grafana/loki-stack -n loki-stack --create-namespace
kubectl -n prometheus port-forward svc/kube-prometheus-stack-grafana 3000:80
```

In Grafana, add Loki (`http://loki.loki-stack.svc.cluster.local:3100`) and query:

```logql
{namespace="project", app="todo-backend"} |= "Rejected"
```

### Database backup

The [todo-backup CronJob](manifests/backup-cronjob.yaml) runs once a day. It dumps the database with `pg_dump` and uploads the file to the `dwk-todo-backup-516518` bucket in Google Cloud Storage.

It uploads with a service account key. The key is not in git, so create the secret by hand:

```sh
kubectl create secret generic storage-sa-key --from-file=key.json=$HOME/storage-sa-key.json -n project
```

### DBaaS vs DIY

DBaaS means a database managed by the cloud provider, such as Google Cloud SQL. DIY means running Postgres yourself in the cluster with a StatefulSet and a PersistentVolumeClaim, like this project does.

#### DBaaS

**Pros**
- Easy to set up: create an instance from the console or with one `gcloud` command
- The provider handles maintenance: OS and database patches, version upgrades, monitoring
- High availability with automatic failover can be turned on with one setting
- Backups are built in: automatic daily backups and point-in-time recovery, and a restore is a few clicks

**Cons**
- Costs more: you pay for the instance even when it is idle, and high availability roughly doubles the price
- Connecting from the cluster takes extra setup: a private IP or the Cloud SQL Auth Proxy, plus IAM permissions
- Fewer configuration options, and you are tied to one provider

#### DIY

**Pros**
- Cheap: it uses the cluster's existing nodes and disks, with no separate database fee
- Full control over the version, configuration and extensions
- Portable: the same manifests work in any Kubernetes cluster

**Cons**
- More work to set up: you write and configure the StatefulSet, Service, Secret and storage yourself
- All maintenance is on you: upgrades, patches, scaling, monitoring and high availability. Replication and failover are hard to set up
- Backups are manual: you write a CronJob that runs `pg_dump` and uploads the dump to storage such as Google Cloud Storage, check that it keeps working, and restore by hand. Volume snapshots are another option, but they only copy the disk

#### Summary

DIY is cheaper and more flexible, which suits small or learning projects. DBaaS costs more but saves a lot of setup, maintenance and backup work, so it is the safer choice for production data.

### Logs

Application logs are in Cloud Logging (Logs Explorer). A new todo in the todo-backend logs:

![todo-backend log in Logs Explorer](logs.png)
