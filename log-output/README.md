## Log output app

Runs in the `exercises` namespace (together with ping-pong). One Pod, two containers sharing the `logs-claim` PersistentVolumeClaim at `/app/logs` (not used by ping-pong):

- `log-generator`: writes a timestamp and a random UUID to `log.txt` every 5 seconds.
- `log-reader`: serves the last line of `log.txt` and the number of pongs (fetched over HTTP from ping-pong `GET /pings`) on GET `/` (port 8080). Also prints `information.txt` and `MESSAGE` from the [ConfigMap](manifests/configmap.yaml). `GET /healthz` returns `200` only when ping-pong `/pings` responds; used by its readinessProbe.

The `logs-claim` PVC ([logs-pvc.yaml](manifests/logs-pvc.yaml)) uses the cluster's default storage class.

### Deploy to GKE

log-output and ping-pong are exposed through the Gateway API: a [Gateway](manifests/gateway.yaml) and an [HTTPRoute](manifests/httproute.yaml) that sends `/pingpong` to ping-pong (rewritten to `/`) and everything else to log-output. Enable the Gateway API on the cluster once, build the images with `--platform linux/amd64`, then from the repo root:

```sh
gcloud container clusters update dwk-cluster --gateway-api=standard --zone=europe-north1-b
kubectl apply -f log-output/manifests/ -f ping-pong/manifests/
kubectl get gateway -n exercises --watch   # wait for ADDRESS, then a few more minutes
curl http://<ADDRESS>/
curl http://<ADDRESS>/pingpong
```
