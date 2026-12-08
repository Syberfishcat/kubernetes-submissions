## Todo app

Runs in the `project` namespace:

- `todo-app`: frontend with the todo list and a random image.
- `todo-backend`: `GET /todos` and `POST /todos`. Todos are stored in Postgres. Todos over 140 characters are rejected.
- `postgres-ss`: Postgres StatefulSet with one replica. The backend reads `DATABASE_URL` from [postgres-secret.yaml](manifests/postgres-secret.yaml), other settings from [configmap.yaml](manifests/configmap.yaml).
- `random-wiki-todo`: [CronJob](manifests/todo-cronjob.yaml) that adds a `Read <random Wikipedia URL>` todo every hour.

todo-app, todo-backend and Postgres have CPU and memory requests and limits, set from the usage shown by `kubectl top pods`.

Deployed to GKE with [Kustomize](kustomization.yaml), which lists all manifests and sets the image tags (`TODO_APP_IMAGE`, `TODO_BACKEND_IMAGE` are placeholders in the deployments).

- Exposed with a [Gateway](manifests/gateway.yaml) and [HTTPRoute](manifests/httproute.yaml): `/todos` goes to todo-backend, everything else to todo-app.
- todo-backend returns 404 on `/`, so a [HealthCheckPolicy](manifests/todo-backend-healthcheck.yaml) makes the load balancer check `/todos` instead.
- The PVCs use the cluster's default storage class. `PGDATA` points to a subdirectory because GKE disks contain `lost+found`.
- todo-app uses the `Recreate` strategy: its `ReadWriteOnce` PVC can't be attached to a new Pod on another node while the old Pod still holds it.

### Automatic deployment

Every push that touches `the-project/` runs the [GitHub Actions workflow](../.github/workflows/the-project.yaml): it builds both images, pushes them to Artifact Registry (`my-repository`), sets them with `kustomize edit set image` and applies with Kustomize.

Each branch gets its own environment: `main` deploys to the `project` namespace, any other branch to a namespace named after the branch (`kustomize edit set namespace`). Each environment has its own Gateway, so its own IP:

```sh
kubectl get gateway -n <branch>
```

Deleting a branch runs the [delete workflow](../.github/workflows/delete-environment.yaml), which deletes that branch's namespace and everything in it. `main` is never deleted.

The workflow authenticates with Workload Identity Federation (no keys stored). Repository secrets: `GKE_PROJECT`, `SERVICE_ACCOUNT`, `WORKLOAD_IDENTITY_PROVIDER`.

The cluster itself is created by hand:

```sh
gcloud container clusters create dwk-cluster --zone=europe-north1-b --machine-type=e2-small --num-nodes=3 --disk-size=32 --gateway-api=standard
kubectl get gateway -n project --watch   # wait for ADDRESS, then a few more minutes
```

Open `http://<ADDRESS>/`.

To run the CronJob right away:

```sh
kubectl -n project create job --from=cronjob/random-wiki-todo wiki-now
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
