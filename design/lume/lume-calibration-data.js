/* Lume — Calibration & At the table sample data (design study, in-memory). */
(function () {
  window.LUME_CAL = {
    profile: {
      role: 'Full-stack developer',
      stack: ['TypeScript', 'React', 'Node', 'Postgres'],
      domains: ['Vendor calls', 'Cloud infrastructure', 'CI/CD'],
      goal: 'Hold my own when infra vendors explain why something is \u201cour defect\u201d.',
      words: { 'service-account': 1, 'iam-role': 2, 'ingress': 2, 'ci-runner': 3, 'image-layer': 2 }
    },
    roles: ['Student', 'Full-stack developer', 'Backend developer', 'Frontend developer', 'Platform / Infra', 'Data engineer', 'QA engineer'],
    stacks: ['TypeScript', 'JavaScript', 'Python', 'Go', 'SQL', 'React', 'Node', 'Postgres', 'Docker', 'Kubernetes', 'Terraform', 'CI/CD', 'AWS / GCP / Azure'],
    domains: ['Vendor calls', 'Cloud infrastructure', 'CI/CD', 'Databases', 'Security reviews', 'Kubernetes', 'Networking'],
    levels: [
      { value: 0, short: 'Never', hint: 'Never heard of it' },
      { value: 1, short: 'Recognize', hint: 'You know it when you hear it' },
      { value: 2, short: 'Explain', hint: 'You can put it in your own words' },
      { value: 3, short: 'Use', hint: 'You can do the task' },
      { value: 4, short: 'Decide', hint: 'You choose and debug it' }
    ],
    words: [
      { id: 'service-account', term: 'Service account', context: 'Vendor call \u00b7 CI auth', target: 2 },
      { id: 'iam-role', term: 'IAM role', context: 'Cloud console \u00b7 permissions', target: 2 },
      { id: 'ingress', term: 'Ingress', context: 'Kubernetes networking', target: 2 },
      { id: 'ci-runner', term: 'CI runner', context: 'Pipelines', target: 2 },
      { id: 'image-layer', term: 'Image layer', context: 'Docker builds', target: 2 }
    ],
    probe: {
      wordId: 'iam-role',
      sampleAnswer: 'An IAM role is like an account that a person logs into to get permissions\u2026',
      replyHtml: '<p>You have the \u201ccontainer of permissions\u201d part. The piece to fix: an IAM role is <b>not a login</b>. It is a set of permissions that a person, a service or a workload <em>assumes</em> \u2014 and usually no password is involved.</p><p>In your vendor scenario the role is assumed by the vendor\u2019s service account. Keeping \u201cidentity for a workload\u201d separate from \u201clogin for a human\u201d is the distinction to take into the call.</p>',
      resultTitle: 'Misconception \u00b7 shaky',
      resultHtml: '<p>You described an IAM role as a human login. The probe marked the claim <b>Shaky</b> and put it under <b>Check first</b> \u2014 the most useful kind of gap, because you thought it was solid.</p>'
    },
    adjusted: {
      title: 'Service accounts, conversation-ready',
      meta: '8 min \u00b7 bridge card before Lesson 5 \u00b7 target Explain',
      line: '5 of 6 lessons \u00b7 1 bridge card before Lesson 5'
    },
    reviewCard: {
      id: 'sa-fact',
      front: 'What is a service account, and who owns it?',
      back: 'An identity for a workload or service \u2014 not a human login. Its owner is whoever provisions and rotates it: in the vendor call, the vendor platform team.'
    },
    tables: [
      { id: 'defect', title: 'The \u201cyour defect\u201d call', role: 'Vendor call', current: true },
      { id: 'womm', title: 'Works on my machine', role: 'Another team\u2019s dev' },
      { id: 'whitelist', title: 'Just whitelist *', role: 'Security review' },
      { id: 'p1', title: 'It\u2019s a P1, drop everything', role: 'Priorities' }
    ],
    bridgeLesson: {
      id: 'service-account',
      title: 'Service accounts, conversation-ready',
      minutes: 8,
      objective: 'Explain what a service account is, who owns it, and hold your side with facts when a vendor calls it your defect.',
      why: {
        summary: 'You marked \u201cService account\u201d as Recognize: you know the term when you hear it, but you would not defend it in a call. Eight minutes, one sentence and one table to practice at \u2014 enough to stop nodding along when a vendor says \u201cthat\u2019s your defect\u201d.',
        useCases: [
          'A vendor blames your API for failures you cannot reproduce',
          'A security reviewer asks who the CI pipeline runs as',
          'You need the right question about an identity you do not own'
        ],
        whenNot: [
          'You are about to design production IAM for a cloud account \u2014 this is a conversation card, not an IAM course',
          'Your team already owns and documents every workload identity \u2014 bring a real problem instead'
        ]
      },
      pitfalls: { title: 'The trap', detail: 'A service account is not a shared human login. It is an identity for a workload \u2014 and who owns it is a fact you can ask for.' },
      steps: [
        { type: 'intro', id: 'why', label: 'Why', title: 'Why this matters' },
        {
          type: 'theory',
          id: 'model',
          label: 'Mental model',
          title: 'A name for the machine',
          bodyHtml: '<p>A <b>service account</b> is an identity for a non-human workload: a pod, a pipeline, a scheduled job, an integration. It is how the workload proves who it is when it calls another system.</p><p>Two things make it different from what people assume. It is not a shared login, and it does not belong to whoever calls the API \u2014 it belongs to whoever <b>provisions and rotates</b> it. When a call fails with 401 or 403, \u201cwhose identity is this?\u201d is a fact question, not an opinion.</p>',
          example: {
            file: 'pod.yaml',
            language: 'yaml',
            title: 'A pod runs as a service account',
            code: 'apiVersion: v1\nkind: Pod\nmetadata:\n  name: sync-worker\nspec:\n  serviceAccountName: sync-worker',
            explanation: 'The pod does not log in as a person. It runs as the identity named in serviceAccountName, with the permissions granted to that identity.'
          },
          visual: 'sa'
        },
        {
          type: 'lab',
          kind: 'pushback',
          id: 'pushback-defect',
          label: 'At the table',
          title: 'The call: \u201cit\u2019s your defect\u201d',
          promptHtml: '<p>A vendor says your API returned 403s three times last night \u2014 and calls it a defect on your side. The facts are in <b>Evidence</b>. Answer with something you can verify.</p>',
          scenario: { chip: 'Vendor call \u00b7 4 min', title: 'The \u201cyour defect\u201d call', role: 'You: full-stack engineer on the integration' },
          evidence: [
            { id: 'log', label: 'Access log', source: 'api-gateway \u00b7 02:00\u201305:00', text: '3 \u00d7 403 on POST /integrations/push \u2014 02:14, 03:14, 04:14. Client: lume-vendor-bot.' },
            { id: 'owner', label: 'Ownership note', source: 'integration contract \u00b7 \u00a74.2', text: 'lume-vendor-bot is provisioned and rotated every 60 minutes by the vendor\u2019s platform team. Not one of ours.' },
            { id: 'deploy', label: 'Deployment list', source: 'our services \u00b7 current', text: 'Our service runs as lume-api. No service account named lume-vendor-bot exists in our account.' }
          ],
          turns: [
            {
              vendor: 'Your API sent back 403 three times last night. That looks like a defect on your side.',
              options: [
                { id: 'concede', text: 'You\u2019re right \u2014 we\u2019ll look into our auth code.', kind: 'weak', note: 'You conceded a defect before seeing a fact.' },
                { id: 'defend', text: 'It\u2019s not us \u2014 our code works.', kind: 'weak', note: 'Probably true \u2014 but a claim without a fact is just the other opinion.' },
                { id: 'ask', text: 'Which client ID got the 403, and at what time? Here\u2019s our log.', kind: 'strong', note: 'You asked for the fact and anchored yours. Good.' },
                { id: 'hunch', text: 'Did your token expire again?', kind: 'ok', note: 'Right hunch, one step early \u2014 no client ID, no time.' }
              ]
            },
            {
              vendor: 'It\u2019s your service account. You configured it.',
              options: [
                { id: 'deny', text: 'That\u2019s not ours. Not our problem.', kind: 'weak', note: 'True and useless: no fact, no way for them to see it.' },
                { id: 'maybe', text: 'Maybe. Send us your request logs?', kind: 'ok', note: 'Polite \u2014 but it leaves ownership of the identity open.' },
                { id: 'cite', text: 'Ours runs as lume-api; the caller is lume-vendor-bot. Your team rotates it \u2014 confirm the last rotation?', kind: 'strong', note: 'You named the owner, cited where you know it from, and gave them one thing to check.' },
                { id: 'all', text: 'We have several accounts; it could be ours.', kind: 'weak', note: 'You conceded an identity your own deployment list rules out.' }
              ]
            },
            {
              vendor: 'Even if it\u2019s ours, we can\u2019t change how it rotates. What do you want us to do?',
              options: [
                { id: 'fix', text: 'Just fix your rotation, then.', kind: 'weak', note: 'A demand with no test. Nothing changes.' },
                { id: 'escalate', text: 'We\u2019ll escalate to your manager.', kind: 'ok', note: 'Sometimes necessary \u2014 but before the cheap test?' },
                { id: 'test', text: 'Keep the rotation. Confirm its last time and watch one 90-minute window with us: if the 403s line up, your client refreshes the token; if not, I own the investigation.', kind: 'strong', note: 'A time-boxed test that can prove one of you wrong. That ends calls.' },
                { id: 'wait', text: 'We\u2019ll retry on our side and see.', kind: 'weak', note: 'You took the retry work and kept the defect.' }
              ]
            }
          ],
          debrief: {
            didWell: ['Asked for the client ID and time before accepting the defect', 'Separated the workload identity from your application', 'Proposed a one-window test instead of escalating'],
            saySooner: '\u201cWhich identity is calling, and who rotates it?\u201d \u2014 ask in the first two minutes.',
            groundTruth: 'The 403s match the hourly rotation of lume-vendor-bot, the vendor\u2019s service account. Their client is fixed by refreshing the token; the identity was never yours.',
            keepFacts: ['Service account = identity for a workload, not a human login', 'Owner = whoever provisions and rotates it', '403 + hourly rotation = test the token refresh, not your code']
          },
          live: {
            label: 'Play it live with the sparring partner',
            openingHtml: '<p><b>Vendor \u00b7 platform engineer:</b> \u201cLet\u2019s run that call again. Your API sent back three 403s last night \u2014 that looks like a defect on your side. Go.\u201d</p><p class="quiet-note">Stay in character: use the facts from Evidence. Reply here; say \u201cdebrief\u201d when you want the truth.</p>'
          }
        },
        {
          type: 'done',
          id: 'done',
          label: 'Done',
          title: 'You have the sentence now',
          bodyHtml: '<p>You can say what a service account is, ask who owns it, and keep a vendor call on facts instead of opinions.</p>',
          takeaways: [
            'A service account is an identity for a workload, not a person',
            'Its owner is whoever provisions and rotates it',
            'Ask: which client ID, what time, what does the log show?',
            'Agree on one test before the call ends'
          ],
          next: 'Deploy, observe, roll back'
        }
      ]
    }
  };
})();