# jansenfleming.com

My personal portfolio and resume at [jansenfleming.com](https://jansenfleming.com), hosted on AWS with a focus on security.

## Architecture

```mermaid
flowchart LR
    U[Visitor] -->|HTTPS| DNS[Cloudflare DNS]
    DNS --> CF[CloudFront]
    CF -->|Origin Access Control| S3[(Private S3 bucket)]
```

- **Cloudflare** – domain and DNS
- **ACM** – free TLS certificate for HTTPS
- **CloudFront** – serves the site over HTTPS
- **S3** – private bucket that stores the site files

## What I've built

- Registered the domain on Cloudflare and pointed it to CloudFront
- Got a TLS certificate from ACM, validated through DNS
- Created a private S3 bucket with all public access blocked
- Set up CloudFront with Origin Access Control so only CloudFront can read the bucket
- Forced all traffic to HTTPS

## Security choices

- **Private bucket instead of S3 website hosting** – website hosting needs a public bucket and only supports HTTP
- **Only CloudFront can access the bucket** – going to the bucket URL directly returns `Access Denied`
- **No dots in the bucket name** – dots break S3's HTTPS certificate, so I recreated the bucket as `jansenfleming-com`
- **Updated CloudFront right after deleting the old bucket** – prevents someone from claiming the old bucket name and serving content on my domain (S3 bucket takeover)
- **Cloudflare proxy turned off** – keeps HTTPS and security settings handled by CloudFront

## Testing

| Test | Result |
|---|---|
| Site loads at `https://jansenfleming.com` | ✅ |
| Direct S3 bucket URL returns `Access Denied` | ✅ |
| HTTP redirects to HTTPS | ⬜ |
| securityheaders.com grade | ⬜ |
| SSL Labs grade | ⬜ |

## Next steps

- [ ] CI/CD with GitHub Actions, using OIDC so no AWS keys are stored
- [ ] Add security headers to CloudFront
- [ ] Rebuild the setup with Terraform
- [ ] Add projects, writeups and resume to the site

## Repo structure

```
.
├── site/        # Website files
│   └── index.html
└── README.md
```
