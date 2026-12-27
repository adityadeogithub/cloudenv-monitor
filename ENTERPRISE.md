# Strata enterprise pilot guide · Configuration ruleset 2.0

Strata 4.0 runs a cloud monitoring console, an event receiver and a read-only Azure worker. See the [monitoring guide](MONITORING.md) for the live dashboard, JSON reports, deployment requirements and operational limits. The demonstrations, manual scans and report formats below apply to the separate offline file `index.html`.

**Intended use** — An analyst can review sanitized cloud configuration exports on a managed workstation, document AI application controls and share a report with a resource owner. A release team can use the same checks on local files in a build pipeline. No customer connection, agent, live probing or model API is involved.

## Demonstrate the product

1. Open `index.html` and select **AI security**. The demo contains eight AI findings across 18 checks. The opening dashboard includes other cloud and website examples as well.
2. Open the prompt attack finding. Compare the declared filter action with the recommended fix. A matching configuration cannot establish that the application invokes that guardrail.
3. Select **New scan** and import the four files from `examples/enterprise/`. The supplied examples produce 13 findings, including eight AI findings. All data is synthetic.
4. Select **AI security → Coverage**. Look for missing fields and unassessed rules. For the entire scan, use the information button next to **Check pass rate**, then **View coverage**.
5. In **Human review**, select **Excessive agency**. Record a gap, a responsible team and an internal ticket reference. The human decision has no effect on automated results. Use references to controlled records, never secret values or private data.
6. Select **Export report**. Use **All findings** for the full review. The AI page defaults to AI findings. Use the masking checkbox before sharing a sanitized copy. Review the file before distributing it. The [sample report](Example-report.html) is a masked HTML export from the synthetic demo.

## What is evaluated

The following 26 controls extend the original 30. IDs are stable within this release. Use the in-app rule library for each severity, rationale and recommended action. Provider links identify the data contracts used for the comparisons.

| IDs | Input | Evidence checked |
| --- | --- | --- |
| AWS-AI-01–02 | [Bedrock GetGuardrail](https://docs.aws.amazon.com/bedrock/latest/APIReference/API_GetGuardrail.html) | Explicit prompt attack filtering, blocking action and strength, plus output handling for the listed personal data entities. Other filters and deployment attachment are outside this check. |
| AWS-AI-03–04 | [SageMaker DescribeNotebookInstance](https://docs.aws.amazon.com/sagemaker/latest/APIReference/API_DescribeNotebookInstance.html) | Direct internet access and notebook user root access |
| AWS-AI-05 | [SageMaker DescribeModel](https://docs.aws.amazon.com/sagemaker/latest/APIReference/API_DescribeModel.html) | Model container network isolation |
| AZ-AI-01–03 | [Azure AI account](https://learn.microsoft.com/en-us/azure/templates/microsoft.cognitiveservices/accounts) | Public access plus the default network action, key authentication, outbound restriction |
| AZ-AI-04 | [Azure AI safety policy](https://learn.microsoft.com/en-us/azure/templates/microsoft.cognitiveservices/accounts/raipolicies) | Enabled and blocking flags for listed filters. An empty list needs review because defaults can be inherited. |
| AZ-AI-05–06 | [Azure ML workspace](https://learn.microsoft.com/en-us/azure/templates/microsoft.machinelearningservices/workspaces) | Public access and managed network isolation mode |
| GCP-AI-01–04, 07 | [Vertex AI Workbench v2](https://notebooks.googleapis.com/$discovery/rest?version=v2) | External IP restriction, Secure Boot, integrity monitoring, IP forwarding and virtual TPM in `gceSetup` |
| GCP-AI-05–06 | [Vertex AI Endpoint v1](https://aiplatform.googleapis.com/$discovery/rest?version=v1) | Request and response payload logging and prediction access logging per deployed model. Metadata logging can aid incident response while payload retention can expose customer content. |
| AWS-10–11 | [IAM account summary](https://docs.aws.amazon.com/IAM/latest/APIReference/API_GetAccountSummary.html) | Root password without MFA, root access keys. A reported absent root password skips the password check. |
| AWS-12–13 | [CloudTrail trail](https://docs.aws.amazon.com/awscloudtrail/latest/APIReference/API_Trail.html) | Multi-region setting and log file validation. Check actual event delivery separately. |
| AZ-10–11 | [Key Vault](https://learn.microsoft.com/en-us/azure/templates/microsoft.keyvault/vaults) | Purge protection, public access plus the default network rule |
| GCP-08–09 | [Google Cloud service account roles](https://cloud.google.com/iam/docs/service-account-permissions) | Project-level Token Creator and Service Account User grants. Include a project resource such as `projects/example` or a project ID with the policy. Verify conditions and inherited grants separately. |

Use exported resource details rather than a list of names. If the provider returns a wrapper, extract the relevant object or array. For a Google Cloud project policy, use `{"resource":"projects/example","bindings":[...]}`. Look at the example files for the expected JSON shape. A project label is a declaration of scope. Do not assign that label to a bucket or service account policy.

### Reading evidence correctly

- **Passed** means the evaluated setting did not match the specific finding condition. Multiple records can trigger the same rule. Checks are equally weighted. A single critical finding can remain when the pass rate rounds to 100%.
- **Flagged** means the setting warrants review. Network controls, inherited policies, alternative logging and intentional exceptions can change the risk. A setting that permits public network traffic does not prove that data is publicly readable.
- **Unknown** means a recognized resource lacked a value needed by an extended control. Provider APIs sometimes omit default values. Supply authoritative evidence before drawing a conclusion. An input containing only unknowns receives no percentage.
- **Not assessed** means the rule did not run on the supplied evidence. Some rules are conditional. For example, the two project IAM rules trigger only when the corresponding role appears. Unknown or future fields may be ignored. Rule counts cannot prove inventory completeness.

The ten human review topics use the [OWASP Top 10 for LLM Applications 2025](https://genai.owasp.org/llm-top-10/) as a guide. These are self-reported decisions. Strata does not verify approvals, test model behavior, inspect model weights or certify compliance. A ticket reference should point to current evidence in the organization's system of record.

## Run checks in a build pipeline

Use Node.js 22 or later and the extracted source folder. The local command has no package dependencies. It accepts explicitly named JSON and text files. It reads files without modifying them and prints a JSON summary to standard output. It omits filenames, resource identifiers, evidence values and review notes.

```sh
node strata.js --fail-on High --require AWS-AI-01,AWS-AI-02 examples/enterprise/aws-ai.json
```

The example deliberately returns exit code 1. Both required rules run, two findings meet the High threshold and one additional finding is Medium. Choose Critical, High, Medium or Low. The default is High. Configure required rules for the supplied resource type, keeping in mind that some rules run only when a specific condition occurs.

| Exit | Meaning | Suggested handling |
| --- | --- | --- |
| 0 | No supplied finding meets the threshold and the specified rules ran | Continue the remaining review. Verify inventory separately. |
| 1 | At least one finding meets the threshold | Require documented disposition or remediation. |
| 2 | Invalid input, warnings, unknown settings or missing required rules | Resolve evidence gaps and check the finding counts. This result takes precedence over exit 1. |

A required rule must have a known result at least once in the batch. It cannot prove every expected asset is present. Compare the supplied inventory with an independently managed manifest and run per resource when scope matters. Protect pipeline inputs from modification and keep the unmasked source records within the customer's approved environment.

## Before commercial rollout

| Area | Evidence to gather with a pilot customer |
| --- | --- |
| Detection quality | Check every supported record type against representative sanitized exports. Have cloud owners classify missed issues and false alarms. Record provider API versions and agreed exceptions. |
| Application safety | Verify the ten review topics with the application owner. Include agent approvals, tenant separation, model provenance, cost limits and sensitive data handling. |
| Product security | Arrange an independent review of file parsing, browser isolation, exported reports, dependencies and the release process. Track issues to closure and establish a vulnerability reporting channel. |
| Evidence management | Use an approved system for retention, approvals and review history. The app has no centralized identity, durable audit trail, exception expiry or multi-user authorization. A masked report retains rule names, decisions, providers, timestamps and counts. |
| Deployment | Deliver a versioned, signed release through a trusted channel and maintain an inventory of components and notices. The supplied archive is unsigned. Validate browser and endpoint management policies before distributing it. |
| Commercial obligations | Agree on ownership, support, incident handling, release schedules, data processing, applicable regulations and licensing with qualified reviewers. No independent audit or compliance certification is included. |

For a hosted deployment, separately design and validate tenant isolation, enterprise sign-in, role-based access controls, encryption, retention, audit logging, backups and incident response. The optional server receives forwarded evidence. It cannot enforce settings or detect activity that the sources do not report.
