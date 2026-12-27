# cloudenv-monitor
**Strata 4.0** monitors cloud security from a single dashboard. It reads one authorized Azure tenant and receives forwarded AWS, Azure and Google Cloud events. Docker Compose starts the dashboard and the Azure worker together.

## Start the live alert service

For a remote Linux VM, follow the [cloud deployment guide](DEPLOYMENT.md) for private repository access, prerequisites, SSH tunneling, backups and updates. To start on a host with Git and Docker Compose v2, run the following commands.

```sh
git clone https://github.com/adityadeogithub/cloudenv-monitor.git strata
cd strata
docker compose up --build -d --wait
```

If you already cloned the repository or extracted the archive, run the Docker commands from its root. For a remote server, use [direct HTTPS](DEPLOYMENT.md#direct-https-on-a-vm) or an [SSH tunnel](DEPLOYMENT.md#3-open-the-dashboard-over-ssh).

## Sign in

Open [Strata on localhost](http://127.0.0.1:8787) or your HTTPS dashboard. Strata has one administrator account per installation. The account can manage the Azure connection and alerts.

**First setup, including upgrades from 3.0 or 3.1.** On **Create your account**, use your existing viewer key once to prove you control this installation. If you need the key, run this command in a private terminal on the server.

```sh
docker compose exec strata node server/keys.js viewer
```

Choose a username and a unique password of at least 12 characters. Select **Create account**. Keep your Compose project name and volumes when updating.

**Returning to Strata.** Use your username and password. You do not need a terminal or viewer key. For a trusted device, select **Keep me signed in for 30 days** in a regular browser window. Otherwise the session lasts up to 12 hours. **Sign out** ends the current session. See [account recovery](DEPLOYMENT.md#account-recovery) if you lose access.

## Review your cloud environment

After sign-in, **Security overview** shows the latest completed checks from your connected Azure subscriptions. First-time users can [connect Azure](#connect-azure) here. If you already use Strata, [update both services together](DEPLOYMENT.md#5-operate-and-update) and keep your volumes. Your worker will collect fresh results automatically.

1. Open **Coverage** and select **Needs attention**. Check for missing permissions or stale data before interpreting any numbers. Inventory counts visible resources, including types without security checks.
2. Filter **Overview** by subscription and priority. Select a finding for the resource, evidence and recommended action. **AI security** focuses on Azure AI and Azure Machine Learning settings.
3. Review **Missing evidence** separately. The pass rate uses only evaluated checks from current collections. It cannot establish that an environment is secure.
4. After an approved fix in Azure, choose **Manage Azure → Check now**. Follow **Check history** to verify that the relevant collection completed. Acknowledging an alert only updates the inbox.

**Export report** downloads a JSON snapshot. It can contain resource identifiers and sensitive configuration evidence. Keep it private. See [scope and limits](MONITORING.md#security-overview).

## Review alerts

Open **Alerts** to see the newest open alerts first. Select a priority card or use **All priorities** to show Critical, High, Medium or Low alerts. Choose a provider and a status to narrow the results. Use **Search alerts** to find a title, source, resource or alert number. The sort menu lets you show the highest priority or oldest alert first.

The inbox starts at **10 rows per page**. Select 20 or 50 in the footer, or use the numbered buttons to move between pages. The same controls are available in configuration findings, AI findings, coverage, check history and the rule library.

## Connect Azure

1. In Microsoft Entra, use a dedicated app registration. Grant its enterprise application **Reader** on the management group or subscriptions approved for monitoring.
2. In **Overview → Connect Azure**, enter **Tenant ID**, **Client ID** and the **Client secret value**. Select **Verify & connect**. No installer, additional Compose file, subscription ID or Azure CLI is needed.
3. Open **Manage Azure** to check subscription discovery, resource counts, permissions and collection times. New findings appear in the alert inbox. Update credentials and disconnect in the same dialog.

The [Azure guide](AZURE.md) covers permissions, data handling and monitoring limits. The [monitoring guide](MONITORING.md) covers event forwarding, notifications and security. Port 8787 now defaults to loopback. The Azure worker has no published ports.

## Direct HTTPS on a VM

For a stable public IPv4 address or DNS name, allow inbound TCP 80 for certificate validation and restrict TCP 443 to your authorized operators. Close public access to 8787. Set these values in the existing `.env` beside `compose.yaml`, replacing the example with your own address.

```dotenv
COMPOSE_PROFILES=https
STRATA_HTTPS_HOST=203.0.113.10
STRATA_HOST=127.0.0.1
```

Run `docker compose up -d --build --wait`. The third service, Caddy, obtains and renews a certificate automatically. Use `https://YOUR_PUBLIC_IP` or the matching DNS name after issuance. See [direct HTTPS](DEPLOYMENT.md#direct-https-on-a-vm) for verification, firewall rules and troubleshooting.

## Offline configuration tool

The remaining sections describe the standalone `index.html` file. Its samples and manual import tools are separate from the deployed cloud console. It reviews cloud access policies, roles, storage settings and website response headers using 56 static checks in the browser. It never connects to a cloud provider or website.

For the AI service formats, pipeline checks, control references and production limitations, see the [enterprise pilot guide](ENTERPRISE.md).

## Start the offline scanner

1. Open **index.html** in a current desktop browser with JavaScript enabled. The initial dashboard uses synthetic demo data.
2. Select **New scan**. Drop in one or more files or choose **Paste data** and an environment. You can try **Use example** first.
3. Select **Run scan**. Check any input notes above the pass rate. Select an individual finding for the source, evidence, impact and recommended fix.
4. Select **Export report** before refreshing or closing the tab. HTML is designed for reading and printing, CSV for spreadsheets and JSON for downstream tools. You can export just the filtered findings. The HTML and JSON summaries still describe the full scan.

To try all four sources, select the four files directly in `examples/` together. You should see six findings. The demo workspace has a larger set of synthetic data. Use the separate files in `examples/enterprise/` for AI and additional cloud checks. **Scan history** and the scan selector at the top let you move between reports created in the current tab.

## AI security

Open **AI security** to inspect findings for Bedrock, SageMaker, Azure AI, Azure ML, Vertex AI and Workbench. Select **AI input guide** to try a provider-specific example. **Coverage** shows passed, flagged, unknown and unassessed checks. **Human review** records a decision, owner and evidence reference for each of ten AI application risks. These are operator declarations and do not change the automated pass rate.

HTML and JSON reports contain full coverage and human review status even when findings are filtered. CSV exports contain findings only. The masking option removes source identifiers, resource labels, evidence and free-text review notes. Review report contents before sharing.

## Prepare the input

Work from configuration exports you are authorized to review. Use UTF-8 files. Remove secrets, cookies, credentials, private keys, tokens and unnecessary personal data before importing. Use short descriptive filenames because file names and resource labels can be included in a report. The application needs no login, keys, terminal, external library or server to run.

| Source | Accepted data | Example |
| --- | --- | --- |
| AWS | IAM policies, role trust policies, inline policies, account authorization details, managed policy attachments, S3 public access blocks | [AWS policy](examples/aws-policy.json) |
| Azure | Role assignments with names or known built-in IDs, custom roles and storage account properties | [Role assignment](examples/azure-assignment.json) |
| Google Cloud | IAM policy bindings, custom role permissions and bucket IAM configuration | [Project policy](examples/google-iam.json) |
| Website | One set of response headers for an HTTPS HTML document | [Response headers](examples/portal.example.com.txt) |

For cloud data, use a JSON object or an array of objects. Azure lists in a top-level `value` array are also supported. File mode automatically recognizes supported structures. Paste mode checks the selected provider. Use up to 30 files per scan, up to 5 MB each and up to 20 MB combined. Use smaller batches for large reports. The app stops if it exceeds its check or finding limits.

### AWS

Use the JSON view of a policy or the exported role details. Include the full policy document to check the statements. Supported keys include `Statement`, `PolicyDocument`, `PolicyVersion.Document`, `AssumeRolePolicyDocument`, `RolePolicyList`, `UserPolicyList`, `GroupPolicyList`, `Policies`, `Roles` and the account authorization detail lists. For policies with multiple versions, the analyzer reads the default version. A list of attached policies alone can only be checked for the AWS-managed AdministratorAccess policy. S3 settings use `PublicAccessBlockConfiguration` or its four Boolean fields directly.

### Azure

Use JSON from role definitions, assignments or storage account properties. CSV files from the portal need to be exported as JSON records first. Include a role definition name and scope for assignments. The analyzer also recognizes the built-in role IDs for Owner, Contributor, User Access Administrator and Role Based Access Control Administrator. Include the principal name or ID for identification. Custom roles can use `permissions[].actions`, `permissions[].dataActions` and their exclusions, or the corresponding top-level role fields. Wildcard checks on role definitions only flag full wildcards without exclusions.

### Google Cloud

Use policy JSON with `bindings` containing `role` and `members`. Custom role JSON can supply `includedPermissions`. Bucket settings use `iamConfiguration.uniformBucketLevelAccess.enabled`. Name the file after the resource or project if the policy omits that information. The report shows the role and binding position so you can find the original assignment without copying a full membership list.

### Website

For a page you manage, open the browser's Network panel, select the HTML document and find its response headers. Copy the response fields as one name and value per line, keeping all security headers. The HTTP status line is optional. Omit Set-Cookie, other sensitive values, request headers, response bodies and redirects. Use a separate text file for each page. The app checks Content-Security-Policy presence, Strict-Transport-Security max-age, basic frame protections, X-Content-Type-Options and Referrer-Policy. Missing data can look like a missing protection. A URL alone is insufficient.

## Interpreting results

- The pass rate is the rounded percentage of evaluated checks that passed. Missing evidence for extended controls is excluded and counted as unknown. A check can run once for each relevant statement, binding or setting, so the total varies by input. All checks have equal weight. A high pass rate can still include a critical finding.
- Each finding identifies a configuration pattern for review. Verify it against the original resource and the intended use. The tool does not establish actual public exposure or compute effective access. Inheritance, conditions, explicit denies, policy boundaries and other controls can change access.
- The tool evaluates recognized fields only. A partial coverage notice appears for detected unsupported records and conditional permissions. Unknown fields can be ignored without a notice. Inspect **Rule library** for the exact scope. A clean report cannot establish that the configuration or the live environment is secure.
- Website checks cover supplied headers only. The app does not crawl sites, test application behavior, verify TLS or perform penetration testing.
- **Open**, **Reviewed** and **Accepted** are local triage labels. They do not change your infrastructure or pass rate. After making approved changes, review a fresh export.
- The app does not persist scan history or send requests. Reloading clears the tab's working state. Downloaded reports can contain identifiers, resource names, scopes, file names and evidence. Handle them as sensitive information.

## Source and checks

The source is under `src/`. The analyzer is in `src/review.js` and `src/controls.js`. The offline command is `strata.js`. To rebuild the single file, run `node build.js` from the project directory with Node.js 24. Use `node build.js --live` for the server frontend, then `node server/server.js` to run without Docker. The build uses only built-in modules. It embeds the local assets and updates the content security policy for the bundled script.

Run the following checks from the project directory.

- `node --test tests/*.test.js` runs the rule, command-line, event, storage and notification tests on Node.js 24.
- `python tests/browser.py` exercises imports, filters, reports, history, mobile layout and offline operation. This optional integration test requires Python, Playwright and Chromium.

- `python tests/ai-browser.py` checks AI reviews, masked exports, input coverage and mobile behavior. It uses the same test dependencies.

- Run `node build.js --live` and then `python3 tests/inbox-browser.py` to test the inbox against 256 synthetic alerts, including a new arrival during pagination. Add `--screens` to capture desktop and mobile layouts under `scratch/`. No cloud account is required.

- `python tests/live-browser.py` checks the running Compose service. Use a fresh isolated project with webhooks disabled. Export a unique `COMPOSE_PROJECT_NAME` starting with `strataauth` and a free `STRATA_PORT` before starting Compose and running the test. The test creates an administrator, adds synthetic alerts and acknowledges a test record.

The packaged font is Inter under the SIL Open Font License. Interface icons are from Lucide. The full license notices are included in `src/assets/` and in the HTML file. Provider marks identify their respective services.
