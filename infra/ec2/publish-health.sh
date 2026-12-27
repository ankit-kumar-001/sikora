#!/usr/bin/env bash
set -euo pipefail
healthy=0
if scripts/health-check.sh; then healthy=1; fi
aws cloudwatch put-metric-data --region "$AWS_REGION" --namespace Sikora \
  --metric-name Healthy --dimensions "InstanceId=$INSTANCE_ID" \
  --unit Count --value "$healthy"
[[ $healthy == 1 ]]
