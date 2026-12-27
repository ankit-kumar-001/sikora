#!/usr/bin/env bash
# Shared by the first deploy and GitHub Actions. The SSM document also checks
# that this exact revision is still the remote main branch before running it.
set -euo pipefail
instance=${1:?instance id required}
revision=${2:?git commit required}
[[ $instance =~ ^i-[0-9a-f]{17}$ && $revision =~ ^[0-9a-f]{40}$ ]] || exit 2
command_id=$(aws ssm send-command --document-name sikora-lab-deploy \
  --instance-ids "$instance" --parameters "Revision=$revision" \
  --timeout-seconds 120 --query Command.CommandId --output text)
echo "Waiting for Systems Manager command $command_id"
invocation=(ssm get-command-invocation --command-id "$command_id" --instance-id "$instance")
for attempt in {1..210}; do
  if ! status=$(aws "${invocation[@]}" --query Status --output text 2>&1); then
    if [[ $status != *InvocationDoesNotExist* ]]; then echo "$status" >&2; exit 1; fi
  else
    case $status in
      Success) echo "Deployed $revision"; exit 0 ;;
      Pending|InProgress|Delayed) ;;
      *) echo "Deployment $status. Inspect command $command_id in Systems Manager." >&2; exit 1 ;;
    esac
  fi
  sleep 5
done
echo "Timed out waiting for $command_id" >&2
exit 1
