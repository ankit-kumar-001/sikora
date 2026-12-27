# Deploy Sikora on one EC2 Linux instance

This is a disposable, private demo. The [EC2 template](../infra/ec2.yaml)
creates one Amazon Linux 2023 t3.small instance with a 16 GiB encrypted gp3
root disk. The [EC2 Compose file](../compose.ec2.yaml) keeps PostgreSQL on
the container network and binds Express to host loopback. The security group
has no inbound rules. A public IPv4 address provides outbound connectivity.
Use Systems Manager port forwarding to reach the app.

## Before creating resources

- Use a dedicated AWS lab account or project. Check its [Free plan and credit balance](https://aws.amazon.com/free/free-tier-faqs/).
  Compute, IPv4, storage and monitoring can consume credits. The script checks
  for an active Free plan with positive credits before setup or resume. It
  cannot enforce a spending cap after an account upgrade. There is no automatic
  teardown. Do not use real member data.
- Install a current [AWS CLI v2](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html)
  and the [Session Manager plugin](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html).
  Sign in using a temporary role with access to Free Tier plan information,
  CloudFormation, EC2, IAM (including role creation and passing), Systems Manager,
  CloudWatch and Logs. Optional email requires SNS. The script expects a
  default VPC with internet access and a default public subnet.
- Use the [region assigned to your AWS project](https://docs.aws.amazon.com/accounts/latest/reference/project-regions.html).
  Keep the same profile and region for every command. Check the account with
  `aws sts get-caller-identity`. Run from a clean checkout of this repository's
  current `main` after CI passes. The templates trust only this public repository.
  Forks must change both the fetch URL and [OIDC subject](https://docs.github.com/en/actions/reference/security/oidc)
  before use. Anyone able to change the trusted branch can change the host's
  release script. Protect `main` and review workflow and infrastructure changes.

## First release

Set `AWS_REGION` to your project's region or configure it in the CLI profile.
For optional email notifications also set `ALARM_EMAIL` before setup and on
subsequent resume commands. Confirm the SNS subscription in your inbox.

```sh
scripts/aws-lab.sh up
scripts/aws-lab.sh open
```

The first command creates `sikora-lab` and `sikora-lab-monitoring`, waits for
the host to register, then requests the exact main commit through Systems
Manager. The host generates a random signing secret and database password,
keeps them under `/opt/sikora` with root-only access, builds the image and
starts the services. No private SSH key or AWS credential belongs in GitHub.

The second command holds a tunnel open. Free local port 4000 first, then visit
[the app](http://localhost:4000) and check both endpoints from another terminal.

```sh
curl -fsS http://localhost:4000/api/health
curl -fsS http://localhost:4000/api/all-skills
```

Follow the [monitoring checks](monitoring.md) to verify both log streams and
alarm states. Stop the tunnel with Ctrl+C. This leaves the instance running.

## Subsequent releases

In GitHub **Settings → Secrets and variables → Actions → Variables**, add
the three repository variables printed by a successful setup.

| Variable | Source |
| --- | --- |
| `AWS_REGION` | Deployment region |
| `AWS_INSTANCE_ID` | EC2 stack output `InstanceId` |
| `AWS_DEPLOY_ROLE_ARN` | EC2 stack output `DeployRoleArn` |

The [workflow](../.github/workflows/ci.yml) runs tests and scans on pull
requests, pushes to main and manual runs. Only a successful main push with
all three variables can deploy. OIDC grants short-lived credentials. The role
can invoke only the dedicated release document on this instance. The document
rejects stale commits. A failed application health gate attempts to restore
the prior application release. It cannot undo a database migration. A later
monitoring setup failure leaves the healthy application running and fails the job.

## Troubleshooting and cleanup

- If setup fails, inspect stack events and the Systems Manager command ID.
  Use `scripts/aws-lab.sh resume` after correcting a configuration issue
  on an existing host. It re-applies monitoring and the latest main release.
  It does not replace the EC2 stack. For a failed host stack, clean up first.
- This is a short lab. Old release images occupy disk space and all data is
  local to one host. Export any evidence you want to keep. Remove the GitHub
  variables to disable deployment. If CloudFormation created the GitHub OIDC
  provider, ensure no other role has started using it.
- **The following command deletes both stacks, the database, logs and any
  GitHub identity provider created by this lab.** Existing providers supplied
  at setup are left alone. Confirm the account and region first.

```sh
aws sts get-caller-identity
scripts/aws-lab.sh down --confirm
```

Check CloudFormation for failed deletions, then check EC2, EBS and Billing
for remaining resources. Stopping the instance alone leaves the disk allocated.
