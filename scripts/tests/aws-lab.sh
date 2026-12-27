#!/usr/bin/env bash
# Model the AWS CLI responses. These tests must never reach a real AWS account.
set -euo pipefail
cd "$(dirname "$0")/../.."
mock=$(mktemp -d)
trap 'rm -rf -- "$mock"' EXIT
export PATH="$mock:$PATH" TRACE="$mock/trace"
export SHA=0123456789abcdef0123456789abcdef01234567
export HOST_ID=i-1234567890abcdef0
export AWS_REGION=ap-southeast-2
cat > "$mock/git" <<'STUB'
#!/usr/bin/env bash
case $1 in
  rev-parse|ls-remote) echo "$SHA" ;;
  status) echo "${CHANGES:-}" ;;
  cat-file) exit 0 ;;
  *) exit 1 ;;
esac
STUB
cat > "$mock/aws" <<'STUB'
#!/usr/bin/env bash
echo "$*" >> "$TRACE"
case "$1 $2" in
  "freetier get-account-plan-state") echo "$PLAN" ;;
  "ec2 describe-vpcs") echo vpc-test ;;
  "ec2 describe-subnets") echo subnet-test ;;
  "iam list-open-id-connect-providers") echo None ;;
  "cloudformation create-stack"|"cloudformation wait"|"cloudformation deploy") exit 0 ;;
  "cloudformation describe-stacks")
    if [[ $* == *InstanceId* ]]; then echo "$HOST_ID"; else echo role; fi ;;
  "ssm describe-instance-information") echo Online ;;
  "ssm send-command") echo command ;;
  "ssm get-command-invocation") echo "${RESULT:-Success}" ;;
  *) exit 1 ;;
esac
STUB
chmod +x "$mock/git" "$mock/aws"
for plan in 'PAID ACTIVE 100' 'FREE EXPIRED 20' 'FREE ACTIVE 0' 'None'; do
  : > "$TRACE"
  if PLAN=$plan scripts/aws-lab.sh up >/dev/null 2>&1; then exit 1; fi
  [[ $(wc -l < "$TRACE") -eq 1 ]]
  grep -q '^freetier get-account-plan-state' "$TRACE"
done
if scripts/aws-lab.sh down >/dev/null 2>&1; then exit 1; fi
[[ $(wc -l < "$TRACE") -eq 1 ]]
if CHANGES='?? infra/ec2.yaml' PLAN='FREE ACTIVE 100' scripts/aws-lab.sh up >/dev/null 2>&1; then exit 1; fi
[[ $(wc -l < "$TRACE") -eq 2 ]]
PLAN='FREE ACTIVE 100' scripts/aws-lab.sh up > "$mock/log"
grep -q "AWS_INSTANCE_ID=$HOST_ID" "$mock/log"
grep -q "AWS_REGION=ap-southeast-2" "$mock/log"
grep -q 'cloudformation deploy --stack-name sikora-lab-monitoring' "$TRACE"
grep -q "ssm send-command .*--instance-ids $HOST_ID --parameters Revision=$SHA" "$TRACE"
if RESULT=Failed scripts/release.sh "$HOST_ID" "$SHA" >/dev/null 2>&1; then exit 1; fi
if scripts/release.sh "$HOST_ID" invalid >/dev/null 2>&1; then exit 1; fi
echo 'AWS lab guard and release tests passed'
