# Sikora monitoring on EC2

The [monitoring stack](../infra/cloudwatch.yaml) creates the log group before
Docker starts. The `awslogs` driver sends stdout and stderr to separate `app`
and `database` streams in `/sikora/<instance-id>`. Logs expire after three days.
The host timer publishes one `Sikora/Healthy` metric per instance each minute.
The other two alarms use [built-in EC2 metrics](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/viewing_metrics_with_cloudwatch.html).

| Alarm suffix | Trigger | First check |
| --- | --- | --- |
| `health` | Minimum `Healthy` below 1 for two one-minute periods | Check the timer journal for the failed probe or a metric delivery error. |
| `cpu` | Mean CPU at least 80% for two five-minute periods | Run `docker stats --no-stream` on the host to find the busy container. |
| `status` | EC2 reports a failed status check for two one-minute periods | Compare the system and instance checks in the EC2 console. |

The health alarm allows [up to ten minutes for startup](https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-properties-cloudwatch-alarm-warmupconfiguration.html).
After that, missing health samples count as failures when CloudWatch lacks
enough real samples to evaluate. A stopped timer can therefore trigger an alert
even when the web page loads. The local outage drill does not publish to AWS.

## Verify after deployment

Run these commands with AWS CLI v2 in the deployment region. They use the
default stack name. Check for events from both streams and three alarms that
settle into `OK` under normal load.

```sh
id=$(aws cloudformation describe-stacks --stack-name sikora-lab \
  --query 'Stacks[0].Outputs[?OutputKey==`InstanceId`].OutputValue | [0]' --output text)
aws logs tail "/sikora/$id" --since 15m
aws cloudwatch describe-alarms --alarm-name-prefix "sikora-$id-" \
  --query 'MetricAlarms[].[AlarmName,StateValue,StateReason]' --output table
```

On the EC2 host, inspect the timer and its last few results.

```sh
systemctl list-timers sikora-health.timer
sudo journalctl -u sikora-health.service -n 20 --no-pager
```

For optional email, set `AlarmEmail` on the `sikora-lab-monitoring` stack and
confirm the [SNS subscription](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/Notify_Users_Alarm_Changes.html)
from your inbox. Without a subscription, inspect alarm history in CloudWatch.
Export any incident evidence before deleting the stack, which removes its logs.
Short retention limits storage. [Ingestion charges](https://aws.amazon.com/cloudwatch/pricing/)
depend on the amount logged across the account.
