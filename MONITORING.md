# Strata 4.0 · Cloud monitoring

Compose runs the Strata dashboard, receiver, SQLite store and notification worker in the `strata` service. The `azure` service polls an authorized Microsoft Azure tenant after an operator connects it in the dashboard. AWS and Google Cloud require forwarded evidence.

## 1. Start on your computer

Use Docker Compose v2 from the Git checkout or extracted archive. For remote access and the clone commands, see [Deploy Strata on a Linux cloud server](DEPLOYMENT.md).

```sh
docker compose up --build -d --wait
docker compose ps
```

Open [the local dashboard](http://127.0.0.1:8787). Follow [dashboard sign-in](DEPLOYMENT.md#dashboard-sign-in) to create the account once or sign in with your username and password. Select **Alerts → Test alert** to write a local simulation with no external notification. Select its row to acknowledge it.

If the host port is occupied, put `STRATA_PORT=8788` in a local `.env` file and use that port. The web service defaults to loopback. For remote access, use the [HTTPS service](DEPLOYMENT.md#direct-https-on-a-vm) or SSH. Keep inbound 8787 closed. Run `docker compose down` to stop the stack. Keep the named volume when recreating the service. Removing the volume destroys the account, alert database and generated keys.

### Security overview

The deployed console opens on **Overview**. [Connect Azure](AZURE.md) once for direct, read-only monitoring. Until Strata receives current evidence, the pass rate is blank. The standalone `index.html` contains the offline sample workspace and manual imports. Its results never populate this console.

| View | What to check |
| --- | --- |
| Overview | Compare current Azure configuration findings with missing evidence. Select a row for the rule, resource ID, evidence and recommended action. Provider cards open historical alerts across all subscriptions and exclude local test alerts. |
| AI security | Inspect Azure AI and Azure Machine Learning configuration. These checks cover selected resource settings. They cannot evaluate model output, application behavior or prompt safety. |
| Coverage | Check subscriptions, last attempts, errors and stale reads. Compare the list with the subscriptions the owner expects the app to see. |
| Check history | Review the 200 most recent successful policy collections across subscriptions within retention. Each row summarizes one source for one subscription. |
| Rule library | See supported cloud configuration checks. Some require forwarded configurations. The catalog alone cannot tell you which rules ran. |

**Reading the numbers.** The pass rate divides passed checks by passed plus failed checks. Each setting counts separately. Missing fields, stale or failed sources and incomplete collections are excluded. A single resource can contribute several checks. The inventory includes resource types without dedicated rules. Always review coverage alongside the pass rate. Acknowledging an inbox entry has no effect on a configuration finding.

**Export report** downloads JSON for the selected subscription scope and, on AI security, the AI feeds. It covers all priorities and pages independent of the table search. Open alert totals cover all subscriptions and providers. The authenticated `GET /api/posture` response, UI and export include up to 5,000 current issues across the deployment, ordered by priority before scope filters. If the limit is reached, review the truncation flag. Counts still include all current results. Protect exports as sensitive data.

**Monitoring interruptions.** The web service checks the Azure worker once per minute. A sustained discovery error, lost subscription, failed or stale feed, or unreachable worker after connection can raise a High alert when observed for at least a minute. Each unchanged problem alerts once until recovery. This timer starts when Strata sees the problem. It is additional to Azure polling and source delays. [Configure webhook delivery](#5-deliver-notifications-when-the-dashboard-is-closed) for background notifications. Monitor the host and web service externally because they cannot notify you during a complete outage.

### Alert inbox

Priority cards count all retained open alerts across providers. The small charts group those open alerts by the UTC date they arrived for the last 14 days. Acknowledgement removes an alert from the open count and the chart. Select a card to open that priority, or use **All priorities** to filter the current status. Critical has its own filter. Priority filters and sorting only affect the dashboard. The webhook threshold is unchanged.

Use **Open**, **Acknowledged** or **All** with search, provider and priority filters. Changes to these controls reset the page to 1. The number beside **Alert inbox** counts the matching alerts. While you browse older pages, Strata holds back newly received records so they do not shift page boundaries. Select **New alerts available** or return to page 1 to include them. Acknowledgements and retention still take effect while you browse.

The authenticated `GET /api/alerts` endpoint accepts `priority` (Critical, High, Medium or Low), `page` (from 1), `limit` (10, 20 or 50), `sort` (newest, oldest, highest or lowest) and `q` (up to 128 characters), in addition to `state`, `provider` and the older `before` cursor. Omit priority to include all levels. It defaults to 10 records and returns `matched`, `page`, `pages` and `limit`. Pass the first response's `totals.latest` as `until` to exclude newer arrivals on later pages. Avoid logging query strings at your proxy because search terms can include resource names.

## 2. Establish a trusted delivery path

Strata generates four different secrets on first start. Retrieve only the required sender key in a private terminal. The following commands print secrets.

```sh
docker compose exec strata node server/keys.js aws
docker compose exec strata node server/keys.js azure
docker compose exec strata node server/keys.js gcp
```

The dashboard administrator can manage Azure connections, read and acknowledge alerts, simulate events and retry notifications. Protect this account. Version 3.2 replaces viewer-key authorization on dashboard APIs with sessions. The viewer key works only for initial setup. Each sender key can only submit to its provider's event and configuration paths. No key grants access to your cloud. Never use cloud credentials as sender keys. Only the dedicated Connect Azure form accepts the Entra application secret.

- Use a trusted gateway with verified HTTPS or a private relay in front of Strata for remote senders. Cloud services cannot reach your local loopback address. Forward only the exact ingestion routes necessary for each sender. Enforce authentication, source restrictions where supported, request size limits and rate limits. Keep the dashboard routes on your private operator network.
- Send an uncompressed JSON body with `Content-Type: application/json` and `X-Strata-Key: <provider key>` or `Authorization: Bearer <provider key>`. Do not put secrets in URLs. Use the provider's secret manager. Disable request body and authorization header logging.
- The receiver authenticates the key holder. It does not validate a cloud identity or vendor signature itself. An approved relay must validate the origin of any events it accepts. A compromised sender key could create false records.
- Use TLS for browser traffic outside localhost. The browser stream at `GET /api/stream` uses an HttpOnly, SameSite=Strict session cookie, a 15-second heartbeat and server-sent events. Preserve the original Host and Origin headers through the proxy. Disable cookie and request body logging. Turn off proxy buffering and use an idle timeout above 45 seconds. Use a dedicated origin and restrict the operator interface behind enterprise identity controls.

## 3. Route security events

| Provider | POST path | Accepted input |
| --- | --- | --- |
| AWS | `/api/events/aws` | GuardDuty finding, Security Hub ASFF finding batch or a CloudTrail detail, including supported EventBridge envelopes |
| Azure | `/api/events/azure` | Azure Monitor common alert schema, supported Defender for Cloud alerts, successful Activity Log changes, Entra ID sign-in records with explicit risk data |
| Google Cloud | `/api/events/gcp` | Security Command Center finding notification, Cloud Audit Log entry or a Pub/Sub JSON wrapper containing one of these records |

Use the synthetic files under `examples/events/` to understand the required shape. Provider features, licenses, organization settings and region coverage affect which records exist. Test each real path with a provider-generated sample and verify the originating ID in Strata before depending on it.

### AWS

1. In the appropriate accounts and regions, configure GuardDuty or Security Hub and CloudTrail management events as required. Confirm event delivery in the source region.
2. Create an EventBridge API destination connection with API key header `X-Strata-Key` and the AWS sender key. Use HTTPS POST to the AWS event path. Allow its invocation role to invoke only that destination.
3. Use [the finding pattern](deploy/aws/findings-pattern.json) and [the audit pattern](deploy/aws/audit-pattern.json) in separate EventBridge rules. Send the matched event without a payload transformation. Configure retries, dead-letter handling and failure alarms.
4. GuardDuty severity maps to Critical from 9, High from 7, Medium from 4 and Low below 4. Security Hub expects ASFF `Id`, `Title` and `Severity.Label`. Transform other formats, including OCSF, before submission. Forwarding both services can surface the same incident under different provider IDs.

Selected successful changes include logging shutdown, changes to access policies and role trust, IAM user console login without MFA, root sign-in, access key creation and public access control changes. An approved administrative operation can also trigger an alert.

### Microsoft Azure

For direct monitoring follow [Connect Azure](AZURE.md). The worker discovers subscriptions and reads supported data using a dedicated Entra application. The following forwarding instructions are optional and support additional inputs such as Entra sign-in risk. Overlapping sources can produce distinct alerts for the same incident.

1. Select the relevant Microsoft Defender for Cloud and Azure Monitor alert rules. Use the common alert schema when using action groups. For Entra ID, enable the licensed risk analytics and export sign-ins with the risk level, result and event ID.
2. Route the action group or workflow automation through a trusted Logic App or function. In its HTTP action, set POST to the Azure event path and include the Azure sender key as a secure header from Key Vault. Protect inputs and outputs in run history.
3. Preserve the common alert `data.essentials` object or forward the supported Defender properties. Activity Log records can be sent individually or in a `records` array. For Entra ID, pass a sign-in record or a `SignInLogs` record with its properties. Filter unrelated log categories before forwarding.

The receiver flags successful medium/high-risk sign-ins and accounts marked confirmed compromised. It also flags selected successful role, security rule, Key Vault access and diagnostic setting changes. Missing or hidden Entra risk scores cannot establish whether a sign-in was safe.

### Google Cloud

1. Route selected Security Command Center finding notifications and Cloud Logging audit entries to an approved Pub/Sub topic. Restrict publisher access.
2. Use an authenticated event-driven relay. The optional [Cloud Run functions example](deploy/gcp/index.js) uses Node.js 22, the `sendToStrata` entry point and a Pub/Sub CloudEvent trigger. Deploy only the `deploy/gcp/` directory. Give the function a dedicated identity with access to the specific secret. Set `STRATA_ENDPOINT` to the full HTTPS Google Cloud event URL and bind `STRATA_GCP_KEY` from Secret Manager.
3. Restrict trigger invocation, enable retries with a dead-letter path and monitor delivery failures. The function forwards a Pub/Sub wrapper. Its base64-encoded body must fit within the receiver size limit.

Active, unmuted SCC notifications are accepted. Selected audit records include project IAM changes, public principal grants, service account keys, logging changes and firewall modifications. These records alone do not prove a breach.

## 4. Alert on insecure configurations

Forward a fresh resource snapshot from a trusted configuration inventory, release pipeline or change-triggered function. Use `POST /api/config/aws`, `/api/config/azure` or `/api/config/gcp` with the matching sender key. See [the example](examples/events/azure-configuration.json).

```json
{
  "id": "configuration-revision-042",
  "resource": "production-vault",
  "time": "2026-01-02T10:00:00Z",
  "configuration": {
    "type": "Microsoft.KeyVault/vaults",
    "properties": {"enablePurgeProtection": false, "publicNetworkAccess": "Disabled"}
  }
}
```

Use the same ID when retrying a delivery. Use a new ID for a new observation. Each matching cloud rule can generate an alert. Incomplete evidence produces a coverage notice. The 56-rule library includes five website header checks available through the offline workflow. The snapshot API accepts cloud configurations only. It neither polls the provider nor automatically closes previous alerts when a later configuration passes.

### Local ingestion test

The following example is for a POSIX shell with curl and a local Compose stack. It creates a real inbox record from a synthetic AWS event. **If a webhook is enabled this example can notify your destination.** Use a disposable environment first. The in-app Test alert never sends a webhook.

```sh
printf 'X-Strata-Key: %s\n' "$(docker compose exec -T strata node server/keys.js aws)" |
  curl --fail-with-body --silent --show-error --header @- \
    --header 'Content-Type: application/json' \
    --data-binary @examples/events/aws.json \
    http://127.0.0.1:8787/api/events/aws
```

A first matching delivery returns HTTP 200 and `created: 1`. Repeating the exact event returns `created: 0` and `duplicates: 1`. A recognized event that does not match a rule can return zero for both. An accepted event means Strata processed the delivery. It does not confirm that an external recipient saw a notification.

## 5. Deliver notifications when the dashboard is closed

**Browser alerts** are opt-in, require browser permission and work while the dashboard is open and connected. For background delivery, use a trusted HTTPS notification receiver that accepts the JSON below. Configure email, chat or pager delivery at that receiver. The generic webhook format may require a service-specific adapter.

1. Create a private directory named `secrets` beside `compose.yaml`. Save the full HTTPS receiver URL in `secrets/webhook-url` on one line. Use a secret-bearing URL supplied by your alerting platform and restrict access to the file. Container UID 1000 must be able to read the mounted secret. Never commit the file.
2. Set `STRATA_MIN_SEVERITY` in a local `.env` to Critical, High, Medium or Low. High is the default and includes critical alerts. Then run the following command.

```sh
docker compose -f compose.yaml -f compose.webhook.yaml up --build -d --wait
```

Keep both compose files on subsequent updates. Verify the webhook status in the header and test with an approved non-production receiver. Only matching new alerts are queued. For a real delivery the server sends JSON with `id`, `level`, `provider`, `source`, `received` and `text`. It omits resource IDs, titles, raw payloads and credentials. Delivery requires a 2xx response within seven seconds. Redirects are rejected. Configure the receiver to honor `Idempotency-Key` because a retry may follow a lost response.

Failed attempts retry after approximately 5 seconds, 30 seconds, 2 minutes, 10 minutes and 1 hour. After six failed attempts the inbox marks the notification failed and offers a retry in its details. The queue persists with the alert. Acknowledgment leaves the delivery state unchanged. A webhook that has been disabled cannot drain a previously queued backlog. Monitor both the receiver and the queue.

## 6. Operational limits

The local SQLite database stages projected results until a full subscription feed succeeds. It stores collection summaries, current evidence, resource identifiers and monitoring state. New successful collections replace detail for the preceding collection. Summaries and evidence follow the alert retention interval. Interrupted staging records expire after a day at the next cleanup. The coverage watcher retains subscription identifiers to detect loss of visibility until the connection is disconnected and the watcher observes that state.

- Authenticated JSON requests are limited to 1 MiB, with up to 100 entries in supported event batches and up to 100 alerts per snapshot. Split larger submissions. Status codes 400, 401, 413, 415 and 422 indicate invalid content, wrong credentials, size, media type or unsupported structure. Route rejected deliveries for investigation. Use backoff for transient failures.
- The UI shows the last accepted delivery per provider, including retries and recognized events with no finding. A connected stream only confirms the browser connection. Independently monitor provider rules, forwarding failures, delivery timestamps, service health, disk capacity and end-to-end canaries. Configure out-of-band failure notifications. A quiet feed may mean telemetry stopped.
- Check `GET /healthz` for process and database availability. This endpoint does not test external services. The server permits 100 simultaneous streams. The initial webhook worker processes notifications sequentially. Burst traffic and slow receivers can increase latency.
- Keep alerts for 30 days by default. Set `STRATA_RETENTION_DAYS` from 1 to 3650. Expiry runs on startup and hourly. It removes acknowledged, open and queued records alike. The inbox stores projected fields including titles, resource identifiers, source record IDs and timestamps. Sensitive metadata can appear in these fields. Use encrypted storage, controlled backups and tested restore procedures. Raw incoming documents are not saved by the application.
- The data volume holds the alerts database, `account.sqlite` and four generated plaintext key files by default. The account database stores a salted scrypt password hash and session token digests. The server allows up to 20 sessions and blocks sign-in for 30 seconds after five failed attempts. Use a gateway rate limit as well. Restrict Docker and volume access. For managed secrets, configure distinct `STRATA_VIEWER_KEY_FILE`, `STRATA_AWS_KEY_FILE`, `STRATA_AZURE_KEY_FILE`, `STRATA_GCP_KEY_FILE` paths readable by the container. Use 32 random bytes encoded as hex for each. Rotate sender keys by updating the secret, restarting the service and reconfiguring its sender. Changing the viewer key cannot reset the account. Use [account recovery](DEPLOYMENT.md#account-recovery) for that. Keep mounted keys in place to avoid fallback to generated files.
- This is a single-organization pilot with one administrator account. No per-user audit identity, built-in SSO, tenant isolation, high availability or guaranteed detection time is included. Verify a proposed production deployment independently. Review the [enterprise guide](ENTERPRISE.md).

## 7. Later deployments

The Swarm and Kubernetes examples below deploy the receiver only. Direct Azure monitoring uses the two services and private Unix sockets in the included Docker Compose deployment.

Use **one replica** with durable storage that supports SQLite file locks. Do not share the SQLite file across multiple workers. For true horizontal scaling, use a shared transactional database, a distributed notification queue and a cross-instance event bus.

**Docker Swarm.** [The example stack](deploy/swarm.yaml) has no public port. Replace the image reference with an immutable image available to your cluster. Label exactly one persistent worker `strata_store=true`. Use `docker stack deploy -c deploy/swarm.yaml strata` from a manager. Attach your authenticated TLS gateway to the stack's monitoring network. Node-local volume recovery needs a backup and a deliberate restore on replacement hardware.

**Kubernetes.** [The manifest](deploy/kubernetes.yaml) creates a single-replica Deployment, a 2 GiB persistent volume claim and a ClusterIP service. Set the image reference and a suitable storage class, then use `kubectl apply -f deploy/kubernetes.yaml` in the intended namespace. For local review use `kubectl port-forward service/strata 8787:8787` and, only for initial setup, retrieve the viewer key privately with `kubectl exec deployment/strata -- node server/keys.js viewer`. Restrict pod access with network policies and configure a separate controlled HTTPS route for ingestion.

Both templates use their own storage. Existing Compose data and keys do not move automatically. These examples are starting points for a cluster administrator. They have not been deployed to a live cluster.
