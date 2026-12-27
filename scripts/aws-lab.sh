#!/usr/bin/env bash
# Provision the two lab stacks with AWS CLI v2. Never upgrades the account.
set -euo pipefail
cd "$(dirname "$0")/.."
export AWS_PAGER=""
export AWS_REGION="${AWS_REGION:-${AWS_DEFAULT_REGION:-}}"
stack=sikora-lab
monitoring=$stack-monitoring

output() {
  aws cloudformation describe-stacks --stack-name "$stack" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue | [0]" --output text
}

require_free_plan() {
  local plan
  plan=$(aws freetier get-account-plan-state --region us-east-1 --output text \
    --query '[accountPlanType,accountPlanStatus,accountPlanRemainingCredits.amount]')
  if ! awk '$1 == "FREE" && $2 == "ACTIVE" && $3+0 > 0 { ok=1 } END { exit !ok }' <<<"$plan"; then
    echo 'An active AWS Free plan with credits is required for this lab.' >&2
    exit 1
  fi
}

create_host() {
  local vpc subnet provider
  vpc=$(aws ec2 describe-vpcs --filters Name=is-default,Values=true \
    --query 'Vpcs[0].VpcId' --output text)
  subnet=$(aws ec2 describe-subnets --filters "Name=vpc-id,Values=$vpc" \
    Name=default-for-az,Values=true Name=map-public-ip-on-launch,Values=true \
    --query 'Subnets[0].SubnetId' --output text)
  if [[ $vpc != vpc-* || $subnet != subnet-* ]]; then
    echo 'This lab needs a default VPC with an internet-connected default subnet.' >&2
    exit 1
  fi
  provider=$(aws iam list-open-id-connect-providers \
    --query "OpenIDConnectProviderList[?ends_with(Arn, '/token.actions.githubusercontent.com')].Arn | [0]" \
    --output text)
  if [[ $provider == None ]]; then provider=''; fi

  # Create only. An update to the latest AMI could replace the host and its data.
  aws cloudformation create-stack --stack-name "$stack" --template-body file://infra/ec2.yaml \
    --capabilities CAPABILITY_IAM --parameters "ParameterKey=VpcId,ParameterValue=$vpc" \
    "ParameterKey=SubnetId,ParameterValue=$subnet" "ParameterKey=ExistingProviderArn,ParameterValue=$provider"
  aws cloudformation wait stack-create-complete --stack-name "$stack"
}

configure_lab() {
  local instance status role
  instance=$(output InstanceId)
  [[ $instance =~ ^i-[0-9a-f]{17}$ ]] || { echo 'No lab host found' >&2; exit 1; }
  aws cloudformation deploy --stack-name "$monitoring" --template-file infra/cloudwatch.yaml \
    --parameter-overrides "InstanceId=$instance" "AlarmEmail=${ALARM_EMAIL:-}" \
    --no-fail-on-empty-changeset

  for attempt in {1..60}; do
    status=$(aws ssm describe-instance-information --filters "Key=InstanceIds,Values=$instance" \
      --query 'InstanceInformationList[0].PingStatus' --output text)
    [[ $status == Online ]] && break
    sleep 5
  done
  [[ $status == Online ]] || { echo 'Host did not register with SSM.' >&2; exit 1; }
  scripts/release.sh "$instance" "$(git rev-parse HEAD)"
  echo 'GitHub Actions repository variables for future main pushes'
  echo "AWS_REGION=$AWS_REGION"
  echo "AWS_INSTANCE_ID=$instance"
  role=$(output DeployRoleArn)
  echo "AWS_DEPLOY_ROLE_ARN=$role"
}

if [[ -z $AWS_REGION ]]; then
  AWS_REGION=$(aws configure get region || true)
  [[ -n $AWS_REGION ]] || { echo 'Set AWS_REGION to your AWS project region.' >&2; exit 2; }
fi

case ${1:-} in
  up|resume)
    require_free_plan
    revision=$(git rev-parse HEAD)
    remote=$(git ls-remote https://github.com/ankit-kumar-001/sikora.git refs/heads/main | cut -f1)
    [[ $revision == "$remote" ]] || { echo 'Check out the current remote main commit first.' >&2; exit 1; }
    changes=$(git status --porcelain --untracked-files=all -- infra scripts compose.ec2.yaml Dockerfile)
    [[ -z $changes ]] || { echo 'Commit local deployment edits first.' >&2; exit 1; }
    git cat-file -e HEAD:infra/ec2/install.sh
    trap 'if (( $? != 0 )); then echo "Check both stacks for remaining resources. Use resume or down --confirm." >&2; fi' EXIT
    if [[ $1 == up ]]; then create_host; fi
    configure_lab
    ;;
  open)
    aws ssm start-session --target "$(output InstanceId)" \
      --document-name AWS-StartPortForwardingSession \
      --parameters '{"portNumber":["4000"],"localPortNumber":["4000"]}'
    ;;
  down)
    [[ ${2:-} == --confirm ]] || { echo 'down --confirm deletes the database, logs and host.' >&2; exit 2; }
    for name in "$stack" "$monitoring"; do
      aws cloudformation delete-stack --stack-name "$name"
      aws cloudformation wait stack-delete-complete --stack-name "$name"
    done
    ;;
  *)
    echo 'Usage: scripts/aws-lab.sh up | resume | open | down --confirm' >&2
    exit 2
    ;;
esac
