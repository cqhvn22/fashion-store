"""Aggregate completed k6 runs without pooling percentile estimates."""
import csv
import json
import re
import sys
from collections import defaultdict
from pathlib import Path
from statistics import mean

root = Path(sys.argv[1])
groups = defaultdict(list)
actions = defaultdict(list)


def rows(path):
    with path.open(encoding='utf-8-sig', newline='') as f:
        yield from csv.DictReader(f)


def save(name, records):
    with (root / name).open('w', encoding='utf-8-sig', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=list(records[0]))
        writer.writeheader()
        writer.writerows(records)


def memory(value):
    size, unit = re.fullmatch(r'([0-9.]+)([KMGi]*B)', value.split()[0]).groups()
    return float(size) * {'B': 2**-20, 'KiB': 1/1024, 'MiB': 1, 'GiB': 1024}[unit]


for row in rows(root / 'summary.csv'):
    run = row['run']
    samples = defaultdict(lambda: [0., 0.])
    for sample in rows(root / (run + '-resources.csv')):
        total = samples[sample['time']]
        total[0] += float(sample['cpu'].rstrip('%'))
        total[1] += memory(sample['memory'])
    row['cpuPeak'], row['peakMiB'] = map(max, zip(*samples.values()))
    groups[row['vus']].append(row)
    metrics = json.loads((root / (run + '.json')).read_text())['metrics']
    for key, metric in metrics.items():
        if key.startswith('steady_ms{action:'):
            actions[row['vus'], key.split(':')[1][:-1]].append(metric['values'])

summary = []
for vus, group in groups.items():
    entry = dict(vus=vus, runs=len(group))
    for col in ('avg', 'p50', 'p95', 'p99', 'rps', 'errorRate'):
        entry[col] = round(mean(float(item[col]) for item in group), 6)
    for col in ('cpuPeak', 'peakMiB'):
        entry[col] = round(max(item[col] for item in group), 2)
    entry['stockOK'] = all(item['before'] == item['after'] for item in group)
    summary.append(entry)
save('levels.csv', summary)
save('actions.csv', [dict(vus=vus, action=action, **{
    col: round(mean(item[col] for item in group), 3)
    for col in ('avg', 'med', 'p(95)', 'p(99)')})
    for (vus, action), group in actions.items()])
