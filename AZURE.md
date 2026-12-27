# Connect Azure in Strata

Start both services with `docker compose up -d --build --wait`. Keep the existing project name and volumes to retain the account, alerts and Azure configuration. Retire any separate Azure polling connector to avoid duplicate work.

## Customer permissions

Use one isolated Strata deployment per customer. In [Entra app registrations](https://entra.microsoft.com/), select a dedicated single-tenant application or create one. Copy its **Directory (tenant) ID** and **Application (client) ID**. Under **Certificates & secrets**, create a client secret. Record the expiry date in your secret manager and use the **Value** in Strata. Neither the object ID nor the secret ID works here.

In Azure **Access control (IAM)** grant the corresponding enterprise application **Reader** at the approved management group or subscriptions. The role is inherited by child subscriptions under that group. It allows broad management-plane reads, including sensitive metadata. Grant only the scope the customer approves. Creating the application alone grants no subscription access. Owner and Contributor are unnecessary.

## Dashboard

1. Use the [built-in HTTPS proxy](DEPLOYMENT.md#direct-https-on-a-vm), a private HTTPS endpoint or [SSH tunnel](DEPLOYMENT.md#3-open-the-dashboard-over-ssh) to localhost. Keep inbound 8787 restricted. Use your Strata username and password. For a new account or the first upgrade from viewer-key access, follow [dashboard sign-in](DEPLOYMENT.md#dashboard-sign-in).
2. Choose **Overview → Connect Azure**, enter the three values and select **Verify & connect**. The worker tests authentication and subscription discovery before saving. Keep credentials out of messages, logs, shell arguments, source control and configuration exports.
3. Open **Manage Azure**. Check the discovered subscriptions and individual results. Review any failed checks. A successful login alone cannot establish coverage. A 401 from Entra can indicate a wrong secret value, expired secret or incorrect ID. For an empty list or 403, check IAM scope and allow time for role propagation. Some services require provider registration, enabled plans or additional permissions.
4. Compare a known Azure event with the alert inbox. The dashboard’s local simulation does not test Azure. Set up [webhook notifications](MONITORING.md#5-deliver-notifications-when-the-dashboard-is-closed) if alerts must reach staff while the dashboard is closed.

**Update credentials** verifies the replacement before switching. Rotate before expiry and then revoke the previous secret in Entra. **Disconnect Azure** stops polling, removes saved app credentials and keeps the tenant binding and historical alerts. Revoke access at the provider and handle backups separately. The dashboard’s sign-out button ends the browser session only.

## Coverage

**Manage Azure → Check now** requests fresh inventory and configuration reads across the connected subscriptions. It queues eligible successful feeds and leaves pending reads, automatic retries and provider backoff in place. Wait five minutes between manual checks. The worker continues its normal activity and alert schedules. Check **Coverage** for read errors and **Check history** for completed collections.

The worker waits for all pages of a policy feed before publishing its results. Only a successful, current collection contributes to **Overview**. Missing settings are listed under **Missing evidence**. A failed or stale feed is excluded until it recovers. Verify a fix against a fresh successful check of the affected setting. A finding can also disappear if the resource or subscription is no longer visible.

The first observation of a configuration problem can generate an alert. A repeated observation of the same finding in consecutive successful collections leaves the existing alert unchanged. A recurrence after a clean collection can generate a new alert. The inbox retains its own history, including older configuration warnings from previous versions.

| Approximate interval | Data read |
| --- | --- |
| 1 minute | Last hour of selected successful Activity Log changes and fired Azure Monitor alerts |
| 5 minutes | Active Defender for Cloud alerts, excluding known generation times older than a day |
| 10 minutes | Enabled subscriptions visible in the connected tenant |
| 15 minutes | Visible Azure Resource Manager inventory grouped by resource type |
| 6 hours | Selected role assignments, custom roles, Storage, Key Vault, Azure AI and Azure Machine Learning settings |

All feeds run on initial discovery. Strata reviews broad grants of Owner, Contributor, User Access Administrator and Role Based Access Control Administrator, custom role wildcards, and selected security settings. Activity checks include role writes, network security rule writes, Key Vault access policy changes and deletion of monitoring settings. Compare with approved changes before treating a finding as an incident.

Resource counts include types with no dedicated rule. This pilot does not inspect all data-plane operations, VM processes, effective permissions or sign-in risk. Entra risk signals require [separate forwarding](MONITORING.md#microsoft-azure). Azure Monitor rules and Defender alerts must exist at the source. The standalone offline scanner stays separate.

Polling adds delay. [Microsoft documents a typical 3–20 minute Activity Log delay](https://learn.microsoft.com/en-us/azure/azure-monitor/fundamentals/activity-log). Outages, short-lived alerts, permissions, throttling and large collections can cause gaps. The worker caps subscription discovery at 100 pages and individual feeds at 500 pages. Treat failed or stale results as incomplete. Identical findings may be suppressed while retained. Resolve incidents in Azure and acknowledge alerts separately in Strata.

## Service and data boundaries

The `strata` service serves the browser, verifies the administrator session and stores findings. The `azure` service handles OAuth client credentials and reads Azure public cloud via outbound HTTPS to `login.microsoftonline.com` and `management.azure.com`. The two services exchange commands and findings through dedicated Unix sockets in `azure_ipc`. No Azure sender key or additional public port is needed. No secret is returned by the status API.

The worker stores the connection encrypted with AES-256-GCM in `azure_data`. A separate `azure_keys` volume holds a generated encryption key. A host administrator with both volumes can decrypt the connection. Protect and back up the two volumes separately. For an externally managed key, mount a file containing 64 random hexadecimal characters into the worker and set `STRATA_AZURE_MASTER_KEY_FILE` to its path before first use. Losing or changing the key without migrating the data prevents recovery. Avoid logging request bodies at the proxy.

This is a single-tenant pilot. The Strata administrator can manage the Azure connection. Use separate stacks, storage, operator access, keys and notifications for separate customers. Do not reuse an existing customer’s alert database. The worker health check verifies its local API. Inspect the dashboard for actual Azure feed health. Service logs are available with `docker compose logs --tail 100 strata azure`.

## Verification for developers

Run `node --test tests/*.test.js` with Node 24. The integration tests use synthetic Azure responses, actual local sockets, an encrypted temporary connection and a temporary SQLite store. For browser checks, install Python Playwright and Chromium, then run `node build.js --live`, `python3 tests/azure-browser.py` and `python3 tests/monitor-browser.py`. The last test covers two simulated subscriptions, an access denial, AI findings, report export, a manual recheck and mobile layouts. No real tenant is needed.
