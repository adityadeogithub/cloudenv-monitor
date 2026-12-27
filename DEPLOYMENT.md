# Deploy Strata on a Linux cloud server

Use this guide on an AWS EC2 instance, Azure VM, Google Compute Engine VM or another Linux host that supports Docker. Compose starts the web/API service and a separate Azure collection service. SQLite and the generated keys live in the Compose volume named `strata_alerts`. A fresh server starts with an empty inbox.

## 1. Prepare the server

- Install Git, curl, [Docker Engine and the Docker Compose plugin](https://docs.docker.com/engine/install/). Use a supported Linux image and an account authorized to run Docker. Keep the default BuildKit builder enabled for the read-only build mount.
- Allow SSH from your administration network. Leave TCP 8787 closed to the public internet. The server needs outbound access to GitHub and the Docker registry to clone and build. It also needs access to your HTTPS receiver if notifications are enabled.
- For a private repository, configure GitHub access on the server. A repository-specific [read-only deploy key](https://docs.github.com/en/authentication/connecting-to-github-with-ssh/managing-deploy-keys#deploy-keys) is sufficient for cloning over SSH. Keep the private key outside the project. Avoid embedding credentials in command lines or clone URLs.

Port 8787 now defaults to loopback. Remove any public binding override or set `STRATA_HOST=127.0.0.1` in `.env`. For direct access, use the optional HTTPS profile below. The dashboard requires localhost or HTTPS for credentials. A reverse proxy must preserve the original Host header and support streaming. The worker opens no TCP port.

Check the prerequisites on the server.

```sh
git --version
docker version
docker compose version
```

## 2. Clone and start

Use one clone method. The final argument fixes the checkout directory name to `strata`.

```sh
git clone https://github.com/adityadeogithub/cloudenv-monitor.git strata
```

For an SSH deploy key, use this command instead.

```sh
git clone git@github.com:adityadeogithub/cloudenv-monitor.git strata
```

Start the stack from the checkout. Docker builds the frontend from source, so you do not need Node.js on the host.

```sh
cd strata
docker compose config --quiet
docker compose up --build --detach --wait
docker compose ps
curl --fail --silent --show-error http://127.0.0.1:8787/healthz
```

Expect two healthy services and `{"ok":true}`. The health check verifies the API and storage. Verify cloud event delivery separately.

Optional settings are listed in [.env.example](.env.example). To change defaults, copy it to `.env` before starting or edit your existing `.env` and run the Compose command again. If you change `STRATA_PORT`, adjust the server-side port in the health check and SSH tunnel.

## Direct HTTPS on a VM

This is an alternative to the SSH tunnel in step 3. Caddy runs in the `https` service, publishes ports 80 and 443, forwards the original host to Strata and streams live alerts. A public IP certificate works without a domain. The profile uses the [shortlived certificate profile from Let’s Encrypt](https://letsencrypt.org/2026/01/15/6day-and-ip-general-availability) for IPs and DNS names.

1. Use a static public IPv4 address routed to this VM. For DNS, set an A record to that IP or configure a DNS name label on the Azure public IP resource. Remove any AAAA record pointing elsewhere.
2. In the Azure VM’s network security group and host firewall, allow incoming **TCP 80** from the internet for HTTP-01 validation, including future renewals. Allow **TCP 443** from authorized operators, ideally your laptop’s public IP or your corporate VPN. Keep SSH restricted and close public TCP 8787. Check for broader allow rules. Both 80 and 443 must be available on the VM. Allow outbound DNS and HTTPS to the certificate authority.
3. Set the following values in `.env` in the project directory, preserving other settings. Replace the documentation IP with your own public IPv4 address or fully qualified DNS name. Use no protocol, path or port. If using other profiles, include `https` in the comma-separated profile list.

```dotenv
COMPOSE_PROFILES=https
STRATA_HTTPS_HOST=203.0.113.10
STRATA_HOST=127.0.0.1
```

4. Start the stack. For a server already using the webhook overlay, keep both Compose file arguments.

```sh
docker compose up -d --build --wait
docker compose ps
docker compose logs --tail 40 https
```

5. Wait for certificate issuance. From an allowed workstation, open `https://YOUR_PUBLIC_IP/healthz` or the equivalent DNS URL and check for `{"ok":true}` with a valid certificate. Then open the same address without `/healthz` and [set up the administrator or sign in](#dashboard-sign-in). Never bypass a browser certificate warning.

The local health check only verifies proxy access to Strata. Issuance and automatic renewal are asynchronous. Keep port 80 reachable and the `caddy_data` volume intact. Protect its private keys. Monitor certificate expiry independently. If issuance fails, check the selected IP, DNS, forwarding, conflicting listeners and Azure NSG rules. If Caddy cannot read the public configuration file after extraction, use `chmod 644 deploy/Caddyfile`. Avoid repeated clean deployments, which can trigger issuance limits. If your IP changes, update the host in `.env` and run Compose again.

For local-only access, run `docker compose --profile https stop https`, remove `https` from `COMPOSE_PROFILES` and close 80 and 443 in the firewall. The SSH tunnel remains available.

## 3. Open the dashboard over SSH

In a terminal on your own computer, replace `USER` and `SERVER` with the server login and host. Keep the tunnel open.

```sh
ssh -N -L 127.0.0.1:8787:127.0.0.1:8787 USER@SERVER
```

Visit [the dashboard](http://127.0.0.1:8787) on your computer. If a local application already uses port 8787, change just the first port in the SSH command to 8788 and browse to port 8788.

### Dashboard sign-in

On a new installation or the first upgrade from key-based access, the front page asks you to **Create your account**. Use the existing viewer key once. This prevents an arbitrary visitor from registering first. If you need the key, run the following in the server checkout using a private terminal.

```sh
docker compose exec strata node server/keys.js viewer
```

Enter the key in **One-time setup key**. Choose a case-sensitive username of 3–64 characters beginning with a letter or digit. Use English letters, digits or `._@+-`. Choose a unique password of 12–256 characters and save it in a password manager. Select **Create account**. Under **Alerts**, select **Test alert** and verify the simulation appears in the inbox. Keep keys and credentials out of chat, tickets, logs and commits.

Sign in with the username and password on subsequent visits. Sessions expire after 12 hours by default. **Keep me signed in for 30 days** sets a persistent cookie for that browser. Private or Incognito windows discard it when the last private window closes. Use the same address each time. Select **Sign out** on shared devices. Sign-out has no effect on background monitoring.

### Account recovery

For a lost password, username or suspected account compromise, a server administrator can run this command in a private terminal. It immediately clears the account, revokes every session and prints a fresh one-time setup key. It preserves alerts, sender keys and Azure settings.

```sh
docker compose exec strata node server/account.js reset
```

Reload the dashboard and use the new key to create replacement credentials. The original viewer key stays disabled. If the new key is lost, repeat the reset. Restoring an older backup can restore old credentials and unexpired sessions, so reset the account after a restore before reopening access.

## 4. Enable real cloud alerts

For Azure, choose **Overview → Connect Azure**. Follow [the three-field connection guide](AZURE.md). This option only needs outbound HTTPS. No agent installation on the customer’s cloud resources is required.

The local test does not check a cloud provider. Use the [monitoring guide](MONITORING.md) to set up a protected gateway, separate sender keys and authenticated forwarding. Expose only the necessary ingestion paths through HTTPS. Keep the operator interface private.

| Source | Event path | Starter files |
| --- | --- | --- |
| AWS | `/api/events/aws` | [EventBridge security findings](deploy/aws/findings-pattern.json) and [audit filters](deploy/aws/audit-pattern.json) |
| Microsoft Azure | `/api/events/azure` | [Azure Monitor example](examples/events/azure.json) |
| Google Cloud | `/api/events/gcp` | [Pub/Sub relay](deploy/gcp/index.js) |

Verify one provider-generated test end to end for each connected source. Monitor failed deliveries and source configuration separately. For alerts while the browser is closed, configure [HTTPS webhook delivery](MONITORING.md#5-deliver-notifications-when-the-dashboard-is-closed). Keep both Compose files on future updates if you enable that option.

## 5. Operate and update

**Upgrading to 4.0.** Rebuild both services together. The web service and Azure worker use a new protocol for completed checks. Keep your existing `.env`, including any HTTPS profile. The dashboard adds its tables automatically and retains your alert history. The worker reads its existing encrypted connection and repopulates Overview on the first successful collections. Historical inbox entries cannot establish the current configuration.

Keep the current project directory, Compose project name and volumes to retain the alert database and account. When upgrading from 3.0 or 3.1, complete [dashboard sign-in](#dashboard-sign-in) once after rebuilding. The new Compose file adds the worker automatically. Azure users should back up `azure_data` and `azure_keys` separately with encryption and access controls. The temporary `azure_ipc` volume needs no backup. See [Azure operations](AZURE.md).

Before an update, record the current commit and take a protected, consistent backup of the alert volume. A stopped-service volume snapshot includes the SQLite files and generated keys. Treat it as sensitive. Also back up externally managed secrets separately. Use a maintenance window and configure sender retries during restarts.

```sh
git status --short
git rev-parse HEAD
git pull --ff-only
docker compose config --quiet
docker compose up --build --detach --wait
docker compose ps
```

After the update, sign in and compare **Coverage** against your expected subscription list. Open **Check history** to confirm the time of each successful policy collection. An empty Overview during discovery is expected. For persistent gaps, inspect **Manage Azure** and the service logs.

| Task | Command |
| --- | --- |
| Check logs | `docker compose logs --tail 100 strata azure` |
| Restart | `docker compose restart strata` |
| Stop temporarily | `docker compose stop` |
| Resume | `docker compose start` |
| Remove containers while keeping the volume | `docker compose down` |

Avoid `docker compose down --volumes` unless you intend to erase the database and keys. A Git clone contains no operational data. When moving servers, restore the protected volume before first start or register the new sender keys and update your event routes. Keep one active writer per SQLite database. See [Swarm and Kubernetes](MONITORING.md#7-later-deployments) for the single-replica templates.

## Troubleshooting

- If GitHub reports “Repository not found”, verify the account, repository URL and private repository access. Check the deploy key or organization SSO authorization.
- If Docker reports permission denied, confirm your account can access the Docker service. Docker access is privileged.
- If the service fails to start, inspect the logs and check that the volume is writable by container UID 1000. Verify that the host port is available.
- If the local test works but no provider events arrive, check gateway routing, provider delivery logs, retries and the selected sender key. A connected browser only confirms the stream from Strata.
