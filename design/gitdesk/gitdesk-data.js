/* GitDesk — design study sample data (static, in-memory). Run ids, logs and numbers are illustrative. */
(function () {
  const now = Date.now();
  const iso = (minAgo) => new Date(now - minAgo * 60000).toISOString();
  const done = (number, name, conclusion, durationSec) => ({ number, name, status: 'completed', conclusion, durationSec });
  const running = (number, name) => ({ number, name, status: 'in_progress', conclusion: null, durationSec: null });

  const autoStepsOk = () => [
    done(1, 'Set up job', 'success', 2),
    done(2, 'Run actions/checkout@v4', 'success', 3),
    done(3, 'Run actions/setup-node@v4', 'success', 4),
    done(4, 'Install dependencies', 'success', 21),
    done(5, 'Install pinned OpenCode', 'success', 12),
    done(6, 'Run Auto queue', 'success', 438),
    done(7, 'Complete job', 'success', 2)
  ];
  const auditStepsOk = () => [
    done(1, 'Set up job', 'success', 1),
    done(2, 'Run actions/checkout@v4', 'success', 1),
    done(3, 'Run actions/setup-node@v4', 'success', 2),
    done(4, 'Run spec audit', 'success', 1),
    done(5, 'Post Run actions/setup-node@v4', 'success', 1),
    done(6, 'Post Run actions/checkout@v4', 'success', 1),
    done(7, 'Complete job', 'success', 1)
  ];
  const deployStepsOk = () => [
    done(1, 'Set up job', 'success', 2),
    done(2, 'Run actions/checkout@v4', 'success', 2),
    done(3, 'Run actions/setup-node@v4', 'success', 3),
    done(4, 'Install site dependencies', 'success', 9),
    done(5, 'Build site', 'success', 14),
    done(6, 'Deploy to Cloudflare Pages', 'success', 11)
  ];

  const LOG_AUTO_OK = [
    '##[group]Run Auto queue',
    'with:',
    '  AUTO_MODEL: opencode-go/deepseek-v4.1-flash',
    '  AUTO_MAX_ATTEMPTS: 2',
    '  AUTO_BUDGET_MINUTES: 300',
    '##[endgroup]',
    '[auto-queue] queue: approved Executor: agent specs, lowest spec first',
    '[auto-queue] picked: 0091-lume-curated-content-harness.md',
    '[auto-queue] starting opencode run (attempt 1 of 2)',
    '[auto-queue] task finished in 384s, verification gate passed',
    '$ cd app && npx tsc --noEmit',
    '$ cd app && npx vitest run src/model/lumePlugin.test.ts',
    'Tests  28 passed (28)',
    '[auto-queue] committed feature/0091-lume-curated-content-harness',
    '[auto-queue] pushed the branch for the morning PR train',
    'Auto queue run complete · 1 spec verified'
  ];
  const LOG_AUTO_GATE = [
    '##[group]Run Auto queue',
    'with:',
    '  AUTO_MODEL: opencode-go/deepseek-v4.1-flash',
    '  AUTO_MAX_ATTEMPTS: 2',
    '  AUTO_BUDGET_MINUTES: 300',
    '##[endgroup]',
    '[auto-queue] queue: approved Executor: agent specs, lowest spec first',
    '[auto-queue] queued: 0091, 0092, 0093, 0094, 0095, 0096, 0097, 0098',
    '[auto-queue] branch: feature/0091-lume-curated-content-harness',
    '[auto-queue] starting opencode run (attempt 1 of 2)',
    '[auto-queue] task finished in 96s, running the verification gate',
    '$ cd app && npx tsc --noEmit',
    '$ cd app && npx vitest run src/model/lumePlugin.test.ts',
    'FAIL src/model/lumePlugin.test.ts',
    'Error: Auto queue stopped at the verification gate for spec 0091-lume-curated-content-harness.md',
    'Error: Process completed with exit code 1.'
  ];
  const LOG_AUTO_GATE_2 = [
    '[auto-queue] queue: approved Executor: agent specs, lowest spec first',
    '[auto-queue] picked: 0091-lume-curated-content-harness.md, attempt 2 of 2',
    '[auto-queue] task finished in 91s, running the verification gate',
    '$ cd app && npx spec-audit --strict',
    'Error: Auto queue stopped at the verification gate for spec 0091-lume-curated-content-harness.md',
    'Error: Process completed with exit code 1.'
  ];
  const LOG_OPENCODE_INSTALL = [
    '##[group]Install pinned OpenCode 2.4.3',
    '$ curl -fsSL https://github.com/anomalyco/opencode/releases/download/v2.4.3/opencode-linux-x64.tar.gz -o /tmp/opencode.tar.gz',
    'curl: (22) The requested URL returned error: 404',
    'Error: Process completed with exit code 22.'
  ];
  const LOG_AUDIT_OK = [
    '##[group]Run spec audit',
    '$ node scripts/spec-audit.mjs --strict',
    'spec-audit: 99 specs checked, 0 warnings, 0 errors',
    '##[endgroup]'
  ];
  const LOG_AUDIT_FAIL = [
    '##[group]Run spec audit',
    '$ node scripts/spec-audit.mjs --strict',
    'warning: specs/0090-settings-page.md: Next step is missing',
    'spec-audit: 1 warning',
    '##[error]Process completed with exit code 1.'
  ];
  const LOG_DEPLOY = [
    '$ npm ci --prefix site',
    'added 84 packages in 3.1s',
    '$ npm run build --prefix site',
    'built site/ in 4.2s',
    'Uploading 18 files to Cloudflare Pages…',
    'Deployed to preview · https://preview.lantern.pages.dev'
  ];

  const runs = [
    {
      id: '52120448801', runNumber: 58, number: '#58', workflowId: 'auto-queue', workflowName: 'Auto queue',
      title: 'Auto queue', event: 'schedule', branch: 'main', sha: '61dc89f',
      status: 'in_progress', conclusion: null, createdAt: iso(5), startedAt: iso(5), durationSec: null, attempt: 1,
      jobs: [{
        id: '1001', name: 'auto-queue', status: 'in_progress', conclusion: null,
        steps: [
          done(1, 'Set up job', 'success', 2),
          done(2, 'Run actions/checkout@v4', 'success', 3),
          done(3, 'Run actions/setup-node@v4', 'success', 4),
          done(4, 'Install dependencies', 'success', 20),
          done(5, 'Install pinned OpenCode', 'success', 12),
          running(6, 'Run Auto queue')
        ]
      }],
      log: null
    },
    {
      id: '52116131868', runNumber: 131, number: '#131', workflowId: 'spec-audit', workflowName: 'Spec audit',
      title: 'spec(lume): queue curated content harness and six curated paths', event: 'push', branch: 'main', sha: '61dc89f',
      status: 'completed', conclusion: 'success', createdAt: iso(26), startedAt: iso(26), durationSec: 12, attempt: 1,
      jobs: [{ id: '2001', name: 'audit', status: 'completed', conclusion: 'success', steps: auditStepsOk() }],
      log: { stepNumber: 4, stepName: 'Run spec audit', jobId: '2001', startLine: 41, lines: LOG_AUDIT_OK }
    },
    {
      id: '52103470236', runNumber: 57, number: '#57', workflowId: 'auto-queue', workflowName: 'Auto queue',
      title: 'Auto queue', event: 'workflow_dispatch', branch: 'main', sha: '2f3a9c1',
      status: 'completed', conclusion: 'success', createdAt: iso(170), startedAt: iso(170), durationSec: 482, attempt: 1,
      jobs: [{ id: '3001', name: 'auto-queue', status: 'completed', conclusion: 'success', steps: autoStepsOk() }],
      log: { stepNumber: 6, stepName: 'Run Auto queue', jobId: '3001', startLine: 301, lines: LOG_AUTO_OK }
    },
    {
      id: '52103121041', runNumber: 56, number: '#56', workflowId: 'auto-queue', workflowName: 'Auto queue',
      title: 'Auto queue', event: 'workflow_dispatch', branch: 'main', sha: '2f3a9c1',
      status: 'completed', conclusion: 'failure', createdAt: iso(181), startedAt: iso(181), durationSec: 146, attempt: 1,
      jobs: [{
        id: '3101', name: 'auto-queue', status: 'completed', conclusion: 'failure',
        steps: [
          done(1, 'Set up job', 'success', 2),
          done(2, 'Run actions/checkout@v4', 'success', 3),
          done(3, 'Run actions/setup-node@v4', 'success', 4),
          done(4, 'Install dependencies', 'success', 20),
          done(5, 'Install pinned OpenCode', 'success', 12),
          done(6, 'Run Auto queue', 'failure', 104)
        ]
      }],
      log: { stepNumber: 6, stepName: 'Run Auto queue', jobId: '3101', startLine: 361, lines: LOG_AUTO_GATE }
    },
    {
      id: '52102789675', runNumber: 55, number: '#55', workflowId: 'auto-queue', workflowName: 'Auto queue',
      title: 'Auto queue', event: 'workflow_dispatch', branch: 'main', sha: '2f3a9c1',
      status: 'completed', conclusion: 'failure', createdAt: iso(185), startedAt: iso(185), durationSec: 142, attempt: 1,
      jobs: [{
        id: '3201', name: 'auto-queue', status: 'completed', conclusion: 'failure',
        steps: [
          done(1, 'Set up job', 'success', 2),
          done(2, 'Run actions/checkout@v4', 'success', 3),
          done(3, 'Run actions/setup-node@v4', 'success', 4),
          done(4, 'Install dependencies', 'success', 21),
          done(5, 'Install pinned OpenCode', 'success', 12),
          done(6, 'Run Auto queue', 'failure', 99)
        ]
      }],
      log: { stepNumber: 6, stepName: 'Run Auto queue', jobId: '3201', startLine: 518, lines: LOG_AUTO_GATE_2 }
    },
    {
      id: '52102631369', runNumber: 54, number: '#54', workflowId: 'auto-queue', workflowName: 'Auto queue',
      title: 'Auto queue', event: 'workflow_dispatch', branch: 'main', sha: '2f3a9c1',
      status: 'completed', conclusion: 'failure', createdAt: iso(187), startedAt: iso(187), durationSec: 59, attempt: 1,
      jobs: [{
        id: '3301', name: 'auto-queue', status: 'completed', conclusion: 'failure',
        steps: [
          done(1, 'Set up job', 'success', 2),
          done(2, 'Run actions/checkout@v4', 'success', 3),
          done(3, 'Run actions/setup-node@v4', 'success', 4),
          done(4, 'Install dependencies', 'success', 20),
          done(5, 'Install pinned OpenCode', 'failure', 26)
        ]
      }],
      log: { stepNumber: 5, stepName: 'Install pinned OpenCode', jobId: '3301', startLine: 44, lines: LOG_OPENCODE_INSTALL }
    },
    {
      id: '52071400881', runNumber: 53, number: '#53', workflowId: 'auto-queue', workflowName: 'Auto queue',
      title: 'Auto queue', event: 'schedule', branch: 'main', sha: '0e7b5d2',
      status: 'completed', conclusion: 'success', createdAt: iso(1180), startedAt: iso(1180), durationSec: 482, attempt: 1,
      jobs: [{ id: '3401', name: 'auto-queue', status: 'completed', conclusion: 'success', steps: autoStepsOk() }],
      log: { stepNumber: 6, stepName: 'Run Auto queue', jobId: '3401', startLine: 241, lines: LOG_AUTO_OK }
    },
    {
      id: '52031600412', runNumber: 130, number: '#130', workflowId: 'spec-audit', workflowName: 'Spec audit',
      title: 'docs: fold Lume calibration into the truth docs', event: 'push', branch: 'main', sha: 'a8f02c4',
      status: 'completed', conclusion: 'failure', createdAt: iso(1400), startedAt: iso(1400), durationSec: 18, attempt: 1,
      jobs: [{
        id: '2301', name: 'audit', status: 'completed', conclusion: 'failure',
        steps: [
          done(1, 'Set up job', 'success', 1),
          done(2, 'Run actions/checkout@v4', 'success', 1),
          done(3, 'Run actions/setup-node@v4', 'success', 2),
          done(4, 'Run spec audit', 'failure', 9)
        ]
      }],
      log: { stepNumber: 4, stepName: 'Run spec audit', jobId: '2301', startLine: 12, lines: LOG_AUDIT_FAIL }
    },
    {
      id: '51999011703', runNumber: 129, number: '#129', workflowId: 'spec-audit', workflowName: 'Spec audit',
      title: 'spec(0086): top-bar mode toggle on the right', event: 'push', branch: 'feature/0086-topbar-toggle', sha: '7c92e10',
      status: 'completed', conclusion: 'cancelled', createdAt: iso(1500), startedAt: iso(1500), durationSec: 34, attempt: 1,
      jobs: [{
        id: '2401', name: 'audit', status: 'completed', conclusion: 'cancelled',
        steps: [
          done(1, 'Set up job', 'success', 1),
          done(2, 'Run actions/checkout@v4', 'success', 1),
          done(3, 'Run actions/setup-node@v4', 'success', 2),
          done(4, 'Run spec audit', 'cancelled', 21)
        ]
      }],
      log: null
    },
    {
      id: '51900334420', runNumber: 12, number: '#12', workflowId: 'deploy-site', workflowName: 'Deploy site',
      title: 'Deploy site', event: 'workflow_dispatch', branch: 'main', sha: '9c41e07',
      status: 'completed', conclusion: 'success', createdAt: iso(2900), startedAt: iso(2900), durationSec: 41, attempt: 1,
      jobs: [{ id: '4001', name: 'deploy', status: 'completed', conclusion: 'success', steps: deployStepsOk() }],
      log: { stepNumber: 6, stepName: 'Deploy to Cloudflare Pages', jobId: '4001', startLine: 77, lines: LOG_DEPLOY }
    }
  ];

  const workflows = [
    {
      id: 'auto-queue', ghId: 470238140, name: 'Auto queue', file: 'auto-queue.yml', path: '.github/workflows/auto-queue.yml', state: 'active',
      description: 'Runs approved Executor: agent specs unattended.',
      triggers: { schedules: ['0 22 * * *'], dispatch: true, push: false, pullRequest: false },
      dispatchInputs: []
    },
    {
      id: 'spec-audit', ghId: 470344207, name: 'Spec audit', file: 'spec-audit.yml', path: '.github/workflows/spec-audit.yml', state: 'active',
      description: 'Checks specs against the Lean Spec Kit rules.',
      triggers: { schedules: [], dispatch: false, push: true, pullRequest: true },
      dispatchInputs: []
    },
    {
      id: 'deploy-site', ghId: 470991205, name: 'Deploy site', file: 'deploy-site.yml', path: '.github/workflows/deploy-site.yml', state: 'active',
      description: 'Publishes the marketing site to Cloudflare Pages.',
      triggers: { schedules: [], dispatch: true, push: false, pullRequest: false },
      dispatchInputs: [
        { name: 'environment', description: 'Where to publish', required: true, type: 'choice', options: ['preview', 'production'], default: 'preview' },
        { name: 'note', description: 'Release note shown with the deployment', required: false, type: 'string', default: '' }
      ]
    }
  ];

  // ---------- GitDesk sample data (illustrative) ----------
  const pulls = [
    {
      number: 3, title: 'Auto queue — 2026-12-28', state: 'open', draft: false,
      author: 'github-actions[bot]', authorKind: 'bot',
      head: 'auto/2026-12-28', base: 'main', autoQueue: true,
      mergeable: 'MERGEABLE', review: 'none',
      checks: [
        { name: 'Spec audit', status: 'completed', conclusion: 'success' },
        { name: 'Auto queue', status: 'completed', conclusion: 'success' }
      ],
      additions: 214, deletions: 38, files: 9, commits: 4, comments: 0,
      updatedAt: iso(12), mergedAt: null,
      url: 'https://github.com/marianif/lantern/pull/3',
      labels: [],
      body: 'Automated Auto queue run: two specs verified on the train (0097, 0098). Merging this pull request is a human decision: review the verified specs and fold-back changes before merging.'
    },
    {
      number: 4, title: 'Lume: Dockerfile lab notes for the DevOps path', state: 'open', draft: false,
      author: 'marianif', authorKind: 'human',
      head: 'docs/lume-devops-notes', base: 'main', autoQueue: false,
      mergeable: 'MERGEABLE', review: 'changes_requested',
      checks: [
        { name: 'Spec audit', status: 'completed', conclusion: 'success' },
        { name: 'Docs links', status: 'completed', conclusion: 'failure' }
      ],
      additions: 42, deletions: 3, files: 2, commits: 2, comments: 2,
      updatedAt: iso(95), mergedAt: null,
      url: 'https://github.com/marianif/lantern/pull/4',
      labels: [{ name: 'docs' }],
      body: 'Adds the missing notes to the Dockerfile lesson in the DevOps path, with the two worked-example files and a link back from the lesson summary. The Docs links check is red on one anchor that still needs a heading.'
    },
    {
      number: 5, title: 'Fix Windows path normalisation in the LSP resolver', state: 'open', draft: true,
      author: 'marianif', authorKind: 'human',
      head: 'fix/windows-lsp-path', base: 'main', autoQueue: false,
      mergeable: 'UNKNOWN', review: 'none',
      checks: [
        { name: 'Spec audit', status: 'queued', conclusion: null }
      ],
      additions: 87, deletions: 16, files: 4, commits: 1, comments: 0,
      updatedAt: iso(210), mergedAt: null,
      url: 'https://github.com/marianif/lantern/pull/5',
      labels: [{ name: 'fix' }, { name: 'lsp' }],
      body: 'Draft: normalises separators before comparing LSP file URIs on Windows. Still needs a regression test with drive-letter paths.'
    },
    {
      number: 2, title: 'Auto queue — 2026-12-27', state: 'merged', draft: false,
      author: 'github-actions[bot]', authorKind: 'bot',
      head: 'auto/2026-12-27', base: 'main', autoQueue: true,
      mergeable: 'MERGEABLE', review: 'none',
      checks: [
        { name: 'Spec audit', status: 'completed', conclusion: 'success' },
        { name: 'Auto queue', status: 'completed', conclusion: 'success' }
      ],
      additions: 380, deletions: 51, files: 14, commits: 8, comments: 0,
      updatedAt: iso(54), mergedAt: iso(54),
      url: 'https://github.com/marianif/lantern/pull/2',
      labels: [],
      body: 'Auto queue train with the Lume paths verified by the independent workflow gate.'
    },
    {
      number: 1, title: 'Auto queue — 2026-12-27 (docs)', state: 'merged', draft: false,
      author: 'github-actions[bot]', authorKind: 'bot',
      head: 'auto/2026-12-27', base: 'main', autoQueue: true,
      mergeable: 'MERGEABLE', review: 'none',
      checks: [
        { name: 'Spec audit', status: 'completed', conclusion: 'success' },
        { name: 'Auto queue', status: 'completed', conclusion: 'success' }
      ],
      additions: 25, deletions: 6, files: 3, commits: 3, comments: 0,
      updatedAt: iso(1500), mergedAt: iso(1500),
      url: 'https://github.com/marianif/lantern/pull/1',
      labels: [],
      body: 'First Auto queue pilot: documented the workflow, branches and trust boundary in docs/05-build.md.'
    }
  ];

  const issues = [
    {
      number: 12, title: 'Rust tests slow on a cold cache', state: 'open', author: 'marianif',
      labels: [{ name: 'performance' }, { name: 'dx' }], comments: 3,
      updatedAt: iso(180), url: 'https://github.com/marianif/lantern/issues/12',
      body: 'Cold `cargo test --lib` runs take a while after a clean checkout. Worth checking whether the plugin tests can be split or cached before the next release checklist.'
    },
    {
      number: 11, title: 'Flow canvas: export a frame as PNG', state: 'open', author: 'marianif',
      labels: [{ name: 'feature' }, { name: 'flow-canvas' }], comments: 1,
      updatedAt: iso(420), url: 'https://github.com/marianif/lantern/issues/11',
      body: 'A full-preview frame can be inspected but not exported. A simple PNG export from the preview layer would cover screenshots and handoff notes.'
    },
    {
      number: 10, title: 'Trail digest truncates long function names', state: 'open', author: 'marianif',
      labels: [{ name: 'bug' }, { name: 'trail' }], comments: 0,
      updatedAt: iso(940), url: 'https://github.com/marianif/lantern/issues/10',
      body: 'Some Rust symbols are cut off in the bounded digest. Keep the full name on one line or add a stable short label.'
    },
    {
      number: 9, title: 'Docs: explain the Auto queue schedule in 05-build', state: 'closed', author: 'marianif',
      labels: [{ name: 'docs' }], comments: 2,
      updatedAt: iso(2600), url: 'https://github.com/marianif/lantern/issues/9',
      body: 'Resolved by the first Auto queue train: docs/05-build.md now owns the workflow and schedule.'
    }
  ];

  const branches = [
    {
      name: 'main', default: true, protected: true, autoQueue: false, sha: 'fd8a709',
      commit: 'Merge pull request #2 from marianif/auto/2026-12-27', updatedAt: iso(26), pr: null,
      url: 'https://github.com/marianif/lantern/tree/main'
    },
    {
      name: 'auto/2026-12-28', default: false, protected: false, autoQueue: true, sha: 'c318f54',
      commit: 'spec(0098): verified by auto queue', updatedAt: iso(12), pr: 3,
      url: 'https://github.com/marianif/lantern/tree/auto/2026-12-28'
    },
    {
      name: 'docs/lume-devops-notes', default: false, protected: false, autoQueue: false, sha: '4ab9e21',
      commit: 'docs(lume): Dockerfile lab notes', updatedAt: iso(95), pr: 4,
      url: 'https://github.com/marianif/lantern/tree/docs/lume-devops-notes'
    },
    {
      name: 'fix/windows-lsp-path', default: false, protected: false, autoQueue: false, sha: '9be1c07',
      commit: 'fix(lsp): normalise Windows paths', updatedAt: iso(210), pr: 5,
      url: 'https://github.com/marianif/lantern/tree/fix/windows-lsp-path'
    }
  ];
  window.GITDESK_DATA = {
    repo: { owner: 'marianif', name: 'lantern', defaultBranch: 'main', visibility: 'Public', url: 'https://github.com/marianif/lantern', description: 'Local, plugin-first desktop workbench for real codebases and the agents that work on them.', pushedAt: iso(26) },
    account: 'marianif',
    host: 'github.com',
    workflows,
    runs,
    pulls,
    issues,
    branches,
    setup: {
      missing: {
        icon: 'terminal',
        title: "GitHub CLI isn't installed",
        lede: 'GitDesk talks to GitHub through the GitHub CLI. Install it, sign in once, and the pull requests, issues, branches and Actions for this repository show up here.',
        steps: [
          { state: 'current', title: 'Install the GitHub CLI', text: 'Homebrew is the usual way on a Mac. Lantern looks for gh in the usual places and on PATH.', cmd: 'brew install gh' },
          { state: 'todo', title: 'Sign in to GitHub', text: 'One browser or device-code prompt in your terminal. No token is pasted into Lantern.', cmd: 'gh auth login' },
          { state: 'todo', title: 'Come back and check', text: 'GitDesk uses the gh session already on this Mac.' }
        ]
      },
      unauthenticated: {
        icon: 'lock',
        title: "GitHub CLI isn't signed in",
        lede: 'gh is installed, but it has no account yet. Sign in once in your terminal; GitDesk uses that session and never sees your token.',
        steps: [
          { state: 'done', title: 'GitHub CLI installed' },
          { state: 'current', title: 'Sign in to GitHub', text: 'Follow the browser or device-code prompt in your terminal.', cmd: 'gh auth login' },
          { state: 'todo', title: 'Come back and check' }
        ]
      },
      'no-remote': {
        icon: 'gitBranch',
        title: 'No GitHub remote in this repository',
        lede: "This repository isn't connected to GitHub yet, so there are no Actions to show for it. Point origin at the repository and check again.",
        steps: [
          { state: 'current', title: 'Add a GitHub remote', text: 'Use the repository slug on GitHub in place of owner/repo.', cmd: 'git remote add origin git@github.com:owner/repo.git' },
          { state: 'todo', title: 'Come back and check' }
        ]
      }
    }
  };
})();
