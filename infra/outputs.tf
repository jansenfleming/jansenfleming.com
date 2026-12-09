output "distribution_id" {
  value = aws_cloudfront_distribution.site.id
}

output "cloudfront_domain" {
  value = aws_cloudfront_distribution.site.domain_name
}

output "deploy_role_arn" {
  description = "Paste into the GitHub Actions workflow"
  value       = aws_iam_role.github_deploy.arn
}
