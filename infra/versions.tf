terraform {
  required_version = ">= 1.10"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }

  # Remote state in a separate private bucket (created in Step 3 of the guide)
  backend "s3" {
    bucket       = "jansenfleming-tfstate"
    key          = "site/terraform.tfstate"
    region       = "us-east-2"
    encrypt      = true
    use_lockfile = true
  }
}

# Default region: where the site bucket lives
provider "aws" {
  region = "us-east-2"
}

# CloudFront certificates must live in us-east-1
provider "aws" {
  alias  = "us_east_1"
  region = "us-east-1"
}

data "aws_caller_identity" "current" {}
