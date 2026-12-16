# jansenfleming.com

My portfolio site at **[jansenfleming.com](https://jansenfleming.com)**, and a hands-on AWS cloud security project.

It's a static site, but I built the hosting the way I'd build something that matters: **no public buckets, no long-lived credentials, least-privilege IAM, and every piece of infrastructure in code.** This README covers what I built and why I made each security choice.

<p align="center">
  <img src="docs/images/site-desktop.jpg" alt="jansenfleming.com home page on desktop" width="72%">
  &nbsp;
  <img src="docs/images/site-mobile.jpg" alt="jansenfleming.com home page on mobile" width="20%">
</p>

---

## At a glance

| | |
|---|---|
| **Hosting** | Private S3 bucket behind CloudFront (Origin Access Control) |
| **TLS** | ACM certificate, DNS-validated, TLS 1.2+ only, HTTP → HTTPS redirect |
| **DNS** | Cloudflare (registrar + DNS, proxy off) |
| **Infrastructure as Code** | Terraform, remote state in a separate encrypted, versioned bucket |
| **CI/CD** | GitHub Actions → Gitleaks secret scan → OIDC role → S3 sync + cache invalidation |
| **Credentials stored in GitHub** | None |
| **Cost** | Free tier / a few cents a month |

## Architecture

![Architecture: visitor request path and code-push deploy path](docs/images/architecture.svg)

Two paths, and they never share credentials:

- **Visitors** reach the site through Cloudflare DNS and CloudFront. Only CloudFront can read the private bucket.
- **Deploys** come from GitHub Actions, which trades a short-lived OIDC token for a temporary IAM role that can only update this one bucket and clear this one cache.

## Security decisions

This is the core of the project. Each choice below is a tradeoff I made on purpose.

### 1. The bucket is private, and only CloudFront can read it

- S3 static website hosting needs a **public** bucket and only serves **HTTP**, so I didn't use it.
- The bucket has all four **Block Public Access** settings on, plus default encryption (SSE-S3).
- CloudFront reads it through **Origin Access Control (OAC)**, which signs every request with SigV4.
- The bucket policy allows `s3:GetObject` only for the CloudFront service, and only when `AWS:SourceArn` matches **my** distribution. Another CloudFront distribution pointed at my bucket gets denied.
- **Test:** opening the bucket URL directly returns `AccessDenied`.

### 2. No AWS keys in GitHub: deploys use OIDC

- GitHub Actions gets a **short-lived OIDC token** and swaps it for temporary AWS credentials with `AssumeRoleWithWebIdentity`. Nothing long-lived exists that could leak.
- The role's trust policy requires the right audience (`sts.amazonaws.com`) **and** an exact match on the subject claim: **this repo, `main` branch only**. Pull requests, forks and other branches can't assume it.
- I use GitHub's **immutable subject format**, which pins the owner and repo by **numeric ID**, not by name. If the repo were ever renamed or deleted and someone re-created one with the same name, their tokens still wouldn't match.

### 3. The deploy role can do exactly four things

```text
s3:ListBucket                 → this bucket
s3:PutObject, s3:DeleteObject → objects in this bucket
cloudfront:CreateInvalidation → this distribution
```

No wildcards on resources, and no `s3:GetObject`, IAM or Terraform permissions. Even if the pipeline were compromised, the worst case is a defaced site, which a `git revert` fixes. It can't reach the rest of the account.

### 4. Every deploy is scanned for secrets first

- **Gitleaks** runs before the AWS login step, over the **full git history** (`fetch-depth: 0`), not just the latest commit.
- If it finds anything that looks like a key or token, the job fails and nothing is deployed.

### 5. TLS and headers are handled at the edge

- ACM certificate for the apex and `www`, **DNS-validated**, in `us-east-1` (the only region CloudFront reads certificates from). It auto-renews and the private key never leaves AWS.
- Minimum protocol **TLSv1.2_2021**, SNI only. HTTP requests are redirected to HTTPS.
- CloudFront attaches AWS's managed **SecurityHeadersPolicy** (HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`) to every response.
- The site itself has no inline scripts, no cookies, no analytics and no third-party requests: fonts and JS are self-hosted.

### 6. Cloudflare is DNS only

- The Cloudflare proxy (orange cloud) is **off**. Two CDNs stacked on each other cause TLS conflicts, and it would hide CloudFront's TLS and headers from scanners.
- The apex record is a CNAME to CloudFront, which works through Cloudflare's CNAME flattening.
- I skipped Route 53: a Cloudflare-registered domain must use Cloudflare nameservers anyway, and it saves $0.50/month.

### 7. Infrastructure is code, and the state file is protected

- Everything (bucket, bucket policy, OAC, certificate, distribution, OIDC provider, IAM role) is defined in [`infra/`](infra/).
- I first built it in the console, then imported it into Terraform with **0 resources destroyed** (details in [Terraform automation](#terraform-automation)).
- State lives in a **separate private S3 bucket** with encryption, versioning and native S3 state locking (`use_lockfile`). State files are git-ignored, because state can contain sensitive values.
- Terraform runs **locally**, not in CI. That keeps the deploy role small: the pipeline can publish files but can't change infrastructure.

### 8. I avoided an S3 bucket takeover

- My first bucket was named `jansenfleming.com`. Dots in a bucket name break S3's wildcard TLS certificate, so I re-created it as `jansenfleming-com`.
- Once a bucket is deleted, **anyone** can claim the name. If CloudFront still pointed at it, an attacker could create a bucket with that name and serve their content on my domain.
- So I repointed the CloudFront origin to the new bucket **right after** deleting the old one, so my domain never kept pointing at a name someone else could claim.

### What I chose not to use (yet)

| Skipped | Why |
|---|---|
| AWS WAF | About $14/month, and a static site has little to attack. CloudFront already includes Shield Standard. I'll revisit it when I add dynamic features. |
| Amplify Hosting | It hides the bucket, CDN and IAM details this project is meant to show. |
| Route 53 | Not needed with Cloudflare as registrar. |

## The AWS side

Everything lives in one AWS account. I don't use the root user day to day: I sign in with `aws login` to an assumed role.

| Service | What it does here | How it's locked down |
|---|---|---|
| **S3** (`us-east-2`) | Stores the site files | All 4 Block Public Access settings on · SSE-S3 encryption · static website hosting **off** · bucket policy allows only my CloudFront distribution |
| **CloudFront** | Global CDN and HTTPS endpoint for `jansenfleming.com` and `www` | Origin Access Control (SigV4) · HTTP → HTTPS redirect · TLSv1.2_2021 minimum · GET/HEAD only · managed SecurityHeadersPolicy · IPv6 on |
| **ACM** (`us-east-1`) | Free TLS certificate for apex + `www` | DNS-validated so it auto-renews · private key can't be exported |
| **IAM OIDC provider** | Lets AWS trust tokens from GitHub Actions | Audience must be `sts.amazonaws.com` |
| **IAM role** `github-deploy` | What the pipeline becomes during a deploy | Trust: this repo's `main` branch only, matched by numeric ID · 4 actions on 2 specific resources |
| **S3** (state bucket) | Holds Terraform state | Separate from the site bucket · private · encrypted · versioned · lock file |

**Why `us-east-1` for the certificate?** CloudFront only reads certificates from that region. The site bucket stays in `us-east-2`, close to me.

**Why GET/HEAD only?** A static site never needs `POST`, `PUT` or `DELETE` at the edge, so CloudFront refuses them before they reach anything.

<!-- AWS console screenshots: see the "Screenshots" section below for the capture list -->

## Terraform automation

![Terraform workflow: plan, human review, apply, remote state](docs/images/terraform.svg)

All of the AWS resources above are defined in [`infra/`](infra/). I don't click around in the console to change them: I edit the code, read the plan and then apply.

| File | What it defines |
|---|---|
| [`versions.tf`](infra/versions.tf) | AWS provider `~> 6.0`, a second provider alias for `us-east-1`, and the **S3 remote backend** with native locking |
| [`main.tf`](infra/main.tf) | Site bucket, public access block, encryption, bucket policy, ACM certificate, OAC and the CloudFront distribution |
| [`github-oidc.tf`](infra/github-oidc.tf) | GitHub OIDC provider, the `github-deploy` role and its least-privilege policy |
| [`variables.tf`](infra/variables.tf) | Domain and bucket names |
| [`outputs.tf`](infra/outputs.tf) | Distribution ID, CloudFront domain and deploy role ARN |

### How I brought existing infrastructure into code

I built the first version by hand in the AWS console, then moved it into Terraform without tearing anything down:

1. Wrote the `.tf` files to match what already existed.
2. Used `import` blocks to adopt the live bucket, OAC, certificate and distribution into state.
3. Read the plan line by line. My rule: **0 to destroy, and no unexpected replacements.**
4. Applied: **7 imported, 3 added, 3 changed, 0 destroyed.** The 3 additions were the OIDC provider, deploy role and policy. The changes tightened the distribution (security headers, TLS 1.2_2021) and cleaned up the bucket policy.
5. Ran `terraform plan` again: **No changes.** Code and reality match.
6. Deleted the import blocks, since they're only needed once.

### Day-to-day workflow

```bash
cd infra
terraform fmt -check     # consistent formatting
terraform validate       # catch mistakes early
terraform plan           # read it: anything to destroy or replace?
terraform apply          # only after the plan looks right
```

### Why Terraform runs on my machine, not in CI (yet)

- **Smaller blast radius.** If the pipeline could run `terraform apply`, its role would need broad IAM and CloudFront permissions. Today it can only upload files.
- **Chicken-and-egg.** Terraform creates the OIDC role that CI uses, so the first run had to happen outside CI.
- **Human review.** Imports and IAM changes deserve a person reading the plan.

Next step: `terraform plan` on every pull request with a read-only role, and `apply` on merge with a separate, tightly scoped role.

## Deploy pipeline

![Deploy pipeline: checkout, Gitleaks, OIDC login, S3 sync, invalidate](docs/images/pipeline.svg)

[`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) runs on every push to `main` that changes `site/**`:

1. **Checkout** with full history
2. **Gitleaks** scans for secrets, and stops the job if it finds one
3. **OIDC login** assumes the `github-deploy` role (temporary credentials)
4. **`aws s3 sync ./site … --delete`** uploads changes and removes deleted files
5. **CloudFront invalidation** clears the cache so the update shows right away

## Verification

<!-- TODO: fill in grades and add screenshots to docs/screenshots/ -->

| Check | Result | Evidence |
|---|---|---|
| Site loads over HTTPS | ✅ | |
| Direct S3 bucket URL returns `AccessDenied` | ✅ | `docs/screenshots/s3-access-denied.png` _(placeholder)_ |
| HTTP redirects to HTTPS | ⬜ | `curl -I http://jansenfleming.com` output |
| [SSL Labs](https://www.ssllabs.com/ssltest/analyze.html?d=jansenfleming.com) | ⬜ Grade: _TBD_ | `docs/screenshots/ssllabs.png` _(placeholder)_ |
| [securityheaders.com](https://securityheaders.com/?q=jansenfleming.com) | ⬜ Grade: _TBD_ | `docs/screenshots/securityheaders.png` _(placeholder)_ |
| [Mozilla Observatory](https://developer.mozilla.org/en-US/observatory/analyze?host=jansenfleming.com) | ⬜ Grade: _TBD_ | `docs/screenshots/observatory.png` _(placeholder)_ |
| Gitleaks blocks a planted fake key | ⬜ | `docs/screenshots/gitleaks-fail.png` _(placeholder)_ |
| `terraform plan` shows no drift | ✅ | `docs/screenshots/terraform-no-changes.png` _(placeholder)_ |

<!--
When a screenshot exists, swap the placeholder for an image, e.g.:
![SSL Labs grade](docs/screenshots/ssllabs.png)
-->

## Screenshots

<!--
HOW TO ADD A SCREENSHOT
1. Take it (Cmd+Shift+4 on Mac), save it in docs/screenshots/ with the name below
2. Delete the comment markers around that image line
Before saving, crop or blur: account ID, ARNs, distribution ID, email address.
-->

| | |
|---|---|
| **Direct bucket URL is blocked** | **Bucket: Block Public Access on** |
| <!-- ![AccessDenied](docs/screenshots/s3-access-denied.png) --> _Open the bucket's S3 URL in a browser and capture the `AccessDenied` XML._ | <!-- ![Block Public Access](docs/screenshots/s3-block-public-access.png) --> _S3 → bucket → Permissions tab, top section._ |
| **CloudFront: OAC origin** | **CloudFront: HTTPS + security headers** |
| <!-- ![OAC](docs/screenshots/cloudfront-oac.png) --> _CloudFront → distribution → Origins tab._ | <!-- ![Behavior](docs/screenshots/cloudfront-behavior.png) --> _Behaviors tab → edit: viewer protocol policy and response headers policy._ |
| **IAM: OIDC trust policy** | **IAM: least-privilege permissions** |
| <!-- ![Trust policy](docs/screenshots/iam-trust-policy.png) --> _IAM → Roles → github-deploy → Trust relationships._ | <!-- ![Permissions](docs/screenshots/iam-permissions.png) --> _Same role → Permissions → deploy-site → JSON._ |
| **Terraform: no drift** | **GitHub Actions: green deploy** |
| <!-- ![Plan](docs/screenshots/terraform-no-changes.png) --> _Terminal after `terraform plan` shows "No changes"._ | <!-- ![Actions](docs/screenshots/actions-green.png) --> _Repo → Actions → latest "Deploy site" run, all steps expanded._ |
| **Gitleaks blocks a fake key** | **Scan grades** |
| <!-- ![Gitleaks](docs/screenshots/gitleaks-fail.png) --> _In a throwaway folder (not this repo), put a fake AWS key in a file, run `gitleaks dir .` and capture the finding._ | <!-- ![SSL Labs](docs/screenshots/ssllabs.png) --> _SSL Labs / securityheaders.com result pages._ |

## Repo structure

```text
.
├── site/                    # Deployed as-is to S3
│   ├── index.html, about.html, contact.html, merch.html
│   ├── writeups/            # Project writeups
│   └── assets/              # CSS, JS, self-hosted fonts, images
├── infra/                   # Terraform
│   ├── versions.tf          # Providers + remote state backend
│   ├── variables.tf
│   ├── main.tf              # S3, bucket policy, ACM, OAC, CloudFront
│   ├── github-oidc.tf       # OIDC provider + least-privilege deploy role
│   └── outputs.tf
├── .github/workflows/
│   └── deploy.yml           # Gitleaks → OIDC → S3 sync → invalidation
├── docs/
│   ├── images/              # Diagrams + site screenshots used in this README
│   └── screenshots/         # AWS / Terraform / scan evidence (add your own)
└── README.md
```

## Roadmap

- [ ] Run SSL Labs, securityheaders.com and Mozilla Observatory, and add the grades above
- [ ] Add a strict **Content-Security-Policy** through a custom CloudFront response headers policy (the site already has no inline scripts, so it's ready)
- [ ] Pin GitHub Actions to full commit SHAs, not version tags (supply-chain hardening)
- [ ] Branch protection on `main`: require PRs and passing checks
- [ ] Checkov / tfsec scanning of `infra/` in CI
- [ ] Custom 404 page through CloudFront error responses
- [ ] Cloudflare DNSSEC and a CAA record that only allows Amazon to issue certificates
- [ ] Account guardrails: CloudTrail, IAM Access Analyzer, budget alert
- [ ] Terraform plan on PR / apply on merge, with separate roles
- [ ] Dynamic features (contact form, view counter) with API Gateway, Lambda and DynamoDB

## About me

I'm a System Administrator moving into cloud security, and eventually red team work. This repo is where I practice building things securely from the start.
