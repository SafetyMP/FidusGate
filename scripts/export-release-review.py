#!/usr/bin/env python3
"""Collect a minimal local GitHub PR snapshot for FidusGate. Read-only."""
import argparse
import json
import re
import subprocess
import sys


def snapshot(repo, number, path, first, files, reviews, last):
    def identity(pr):
        return (pr['base']['repo']['full_name'].lower(), pr['number'], pr['base']['sha'],
                pr['head']['sha'], pr['user']['login'], pr['changed_files'])

    if identity(first) != identity(last):
        raise ValueError('PR scope changed during capture; rerun against a stable revision.')
    if identity(first)[:2] != (repo.lower(), number):
        raise ValueError('GitHub returned a different repository or PR.')
    if len(files) != first['changed_files'] or len({item['filename'] for item in files}) != len(files):
        raise ValueError('GitHub returned an incomplete or ambiguous file list.')
    if len(reviews) > 3000 or len({item['id'] for item in reviews}) != len(reviews):
        raise ValueError('Review list exceeds the supported limit or contains duplicates.')
    return {
        'schema': 'fidusgate.github-review.v1',
        'pull': {'number': number,
                 'base': {'sha': first['base']['sha'], 'repo': {'full_name': first['base']['repo']['full_name']}},
                 'head': {'sha': first['head']['sha']}, 'user': {'login': first['user']['login']}},
        'files': [{k: item[k] for k in ('filename', 'previous_filename', 'status', 'patch') if k in item}
                  for item in files if item['filename'] == path or
                  (item['status'] == 'renamed' and item.get('previous_filename') == path)],
        'reviews': [{'id': item['id'], 'commit_id': item.get('commit_id'), 'state': item['state'],
                     'user': {'login': item['user']['login']} if item.get('user') else None}
                    for item in reviews if item['state'] != 'PENDING'],
    }


def capture(repo, number, path):
    base = f'repos/{repo}/pulls/{number}'

    def read(endpoint, paginate=False):
        args = ['gh', 'api', '--hostname', 'github.com', '--method', 'GET']
        if paginate:
            args += ['--paginate', '--slurp']
        value = json.loads(subprocess.check_output([*args, endpoint], timeout=60))
        return [row for page in value for row in page] if paginate else value

    first = read(base)
    files = read(f'{base}/files?per_page=100', paginate=True)
    reviews = read(f'{base}/reviews?per_page=100', paginate=True)
    return snapshot(repo, number, path, first, files, reviews, read(base))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('repo', metavar='OWNER/REPO')
    parser.add_argument('number', metavar='PR', type=int)
    parser.add_argument('path', metavar='PROTECTED_PATH')
    options = parser.parse_args()
    if (not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', options.repo)
            or any(part in ('.', '..') for part in options.repo.split('/')) or not 1 <= options.number < 2**53
            or not re.fullmatch(r'[^\x00-\x1f\x7f]{1,250}', options.path)
            or any(part in ('', '.', '..') for part in options.path.split('/'))):
        parser.error('Expected a repository, positive PR number, and relative protected file path.')
    try:
        result = json.dumps(capture(options.repo, options.number, options.path), indent=2, ensure_ascii=True)
        if len(result) > 1_000_000:
            raise ValueError('Snapshot exceeds the browser import limit.')
    except (OSError, subprocess.SubprocessError, KeyError, TypeError, ValueError) as exc:
        print(f'No snapshot exported: {exc}', file=sys.stderr)
        return 1
    print(result)
    return 0


if __name__ == '__main__':
    sys.exit(main())
