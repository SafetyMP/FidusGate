"""Offline contract tests for the GitHub-export snapshot builder."""
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('release_export', Path(__file__).with_name('export-release-review.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class SnapshotTest(unittest.TestCase):
    def payload(self):
        return {'number': 7, 'base': {'sha': 'a' * 40, 'repo': {'full_name': 'Example/Repo'}},
                'head': {'sha': 'b' * 40}, 'user': {'login': 'author'}, 'changed_files': 1}

    def test_exports_only_protected_path_and_minimal_review_fields(self):
        pr = self.payload()
        files = [{'filename': 'policy.cedar', 'status': 'modified', 'patch': '+policy', 'raw_url': 'not needed'}]
        reviews = [{'id': 12, 'commit_id': 'b' * 40, 'state': 'APPROVED', 'user': {'login': 'reviewer'}, 'body': 'not needed'}]
        out = module.snapshot('example/repo', 7, 'policy.cedar', pr, files, reviews, pr)
        self.assertEqual(out['schema'], 'fidusgate.github-review.v1')
        self.assertEqual(out['files'], [{'filename': 'policy.cedar', 'status': 'modified', 'patch': '+policy'}])
        self.assertEqual(out['reviews'], [{'id': 12, 'commit_id': 'b' * 40, 'state': 'APPROVED', 'user': {'login': 'reviewer'}}])

    def test_refuses_unstable_pr_or_partial_file_list(self):
        pr = self.payload()
        with self.assertRaisesRegex(ValueError, 'changed during'):
            module.snapshot('Example/Repo', 7, 'policy.cedar', pr, [], [], {**pr, 'head': {'sha': 'c' * 40}})
        with self.assertRaisesRegex(ValueError, 'incomplete'):
            module.snapshot('Example/Repo', 7, 'policy.cedar', pr, [], [], pr)


if __name__ == '__main__':
    unittest.main()
