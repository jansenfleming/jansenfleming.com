variable "domain_name" {
  description = "Root domain of the site"
  type        = string
  default     = "jansenfleming.com"
}

variable "bucket_name" {
  description = "Private S3 bucket holding the site files"
  type        = string
  default     = "jansenfleming-com"
}

variable "github_repo" {
  description = "GitHub repo allowed to deploy (owner/name)"
  type        = string
  default     = "jansenfleming/jansenfleming.com"
}

# ---- Fill these in from the commands in Step 4 of the guide ----

variable "distribution_id" {
  description = "Existing CloudFront distribution ID"
  type        = string
  default     = "EN7W02FEML8ZR"
}

variable "origin_id" {
  description = "Existing CloudFront origin ID (from get-distribution-config)"
  type        = string
  default     = "jansenfleming.com.s3.us-east-2.amazonaws.com-mxci24ucyhl"
}

variable "oac_id" {
  description = "Existing Origin Access Control ID"
  type        = string
  default     = "E24WXO96NGI6P7"
}

variable "certificate_arn" {
  description = "Existing ACM certificate ARN in us-east-1"
  type        = string
  default     = "arn:aws:acm:us-east-1:195915447833:certificate/5c0a6842-2488-454b-8da1-508c3b4b5eac"
}
