/* eslint-disable no-console -- A script that prints its result. */
// Puts the files of the package on the branch `release`, as `pnpm pack` gives them:
//   pnpm release:branch
// A project can then install the package from GitHub without a build and without npm:
//   "pdfsmith": "github:<owner>/pdfsmith#<commit of the branch release>"
// The branch has no source and no history of the source. Each commit is one build.
// The script does not push. Push the branch `release` after the script.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BRANCH = 'release';
const root = path.resolve(import.meta.dirname, '..');
const run = (command, args, cwd = root) =>
  execFileSync(command, args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  }).trim();
const succeeds = (command, args) => {
  try {
    execFileSync(command, args, { cwd: root, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};

if (run('git', ['status', '--porcelain']) !== '') {
  console.error(
    'The working tree has changes. Commit them first, so the build has a source commit.',
  );
  process.exit(1);
}
const source = run('git', ['rev-parse', '--short', 'HEAD']);
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'pdfsmith-release-'));
const tree = path.join(temporary, 'tree');
try {
  run('pnpm', ['build']);
  run('pnpm', ['pack', '--pack-destination', temporary]);
  const archive = fs.readdirSync(temporary).find((name) => name.endsWith('.tgz'));
  if (archive === undefined) {
    throw new Error('The command `pnpm pack` gave no file.');
  }

  if (succeeds('git', ['rev-parse', '--verify', '--quiet', `refs/heads/${BRANCH}`])) {
    run('git', ['worktree', 'add', tree, BRANCH]);
  } else if (
    succeeds('git', ['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${BRANCH}`])
  ) {
    run('git', ['worktree', 'add', '-b', BRANCH, tree, `origin/${BRANCH}`]);
  } else {
    run('git', ['worktree', 'add', '--orphan', '-b', BRANCH, tree]);
  }
  try {
    // The files of the last build go away, so a file that the package no longer has does not stay.
    for (const name of fs.readdirSync(tree)) {
      if (name !== '.git') {
        fs.rmSync(path.join(tree, name), { recursive: true, force: true });
      }
    }
    run('tar', ['-xzf', path.join(temporary, archive), '-C', tree, '--strip-components', '1']);
    run('git', ['add', '--all'], tree);
    if (run('git', ['status', '--porcelain'], tree) === '') {
      console.log(`The branch ${BRANCH} already has this build.`);
    } else {
      run('git', ['commit', '--quiet', '-m', `Build ${version} from the commit ${source}`], tree);
    }
    const commit = run('git', ['rev-parse', 'HEAD'], tree);
    console.log(`The branch ${BRANCH} has the build of ${version} at the commit ${commit}.`);
    console.log(`Push it: git push origin ${BRANCH}`);
  } finally {
    run('git', ['worktree', 'remove', '--force', tree]);
  }
} finally {
  fs.rmSync(temporary, { recursive: true, force: true });
}
