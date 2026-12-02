## Log output app

Runs in the `exercises` namespace (together with ping-pong). One Pod, two containers sharing the `logs-claim` PersistentVolumeClaim at `/app/logs` (not used by ping-pong):

- `log-generator`: writes a timestamp and a random UUID to `log.txt` every 5 seconds.
- `log-reader`: serves the last line of `log.txt` and the number of pongs (fetched over HTTP from ping-pong `GET /pings`) on GET `/` (port 8080). Also prints `information.txt` and `MESSAGE` from the [ConfigMap](manifests/configmap.yaml).

The `logs-claim` PVC ([logs-pvc.yaml](manifests/logs-pvc.yaml)) uses the cluster's default storage class.

### Deploy to GKE

log-output and ping-pong are exposed through one [Ingress](manifests/ingress.yaml): `/` goes to log-output, `/pingpong` to ping-pong. Build the images with `--platform linux/amd64`, then from the repo root:

```sh
kubectl apply -f log-output/manifests/ -f ping-pong/manifests/
kubectl get ingress -n exercises --watch   # wait for ADDRESS, health checks take a few more minutes
curl http://<ADDRESS>/
curl http://<ADDRESS>/pingpong
```
