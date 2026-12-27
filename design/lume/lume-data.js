/* Lume — design study sample data (static, in-memory). Product copy in English. */
(function () {
  const DOCKERFILE_GOOD = `FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
RUN npm run build
CMD ["node", "dist/server.js"]`;

  const devops = {
    id: 'devops-for-developers',
    domain: 'DevOps',
    eyebrow: 'Curated path · DevOps',
    title: 'DevOps for developers',
    summary: 'Ship and run software without guessing: containers, pipelines, deploys, and knowing when Kubernetes is overkill.',
    minutesLabel: '2h 03m',
    level: 'Practitioner',
    localeLabel: 'English',
    progressLabel: 'Lesson 2 of 6',
    doneCount: 1,
    outcomes: [
      'Read and write a Dockerfile that builds fast and runs small',
      'Bring a local stack up with Compose and explain what each service needs',
      'Design a CI pipeline that fails fast, and a deploy you can roll back'
    ],
    why: {
      summary: 'Most full-stack developers meet infrastructure at the worst moment: a deploy breaks at 6 pm. This path gives you the mental models first, then puts you at the workbench with real Dockerfiles, Compose files and pipeline configs.',
      useCases: [
        'You own a deploy or a CI pipeline',
        'You are asked to containerise a service',
        'A container works on your laptop but not in CI'
      ],
      whenNot: [
        'You only need a static site on a managed host',
        'Your team already runs a platform you never touch — learn their tool first, not a generic path'
      ]
    },
    lessons: [
      { id: 'containers', n: '01', title: 'From code to a running container', minutes: 18, status: 'done' },
      { id: 'dockerfile', n: '02', title: 'Read and write a Dockerfile', minutes: 22, status: 'current' },
      { id: 'compose', n: '03', title: 'Compose your local stack', minutes: 22, status: 'todo' },
      { id: 'pipelines', n: '04', title: 'Pipelines that fail fast', minutes: 21, status: 'todo' },
      { id: 'deploy', n: '05', title: 'Deploy, observe, roll back', minutes: 24, status: 'todo' },
      { id: 'kubernetes', n: '06', title: 'When you do not need Kubernetes', minutes: 16, status: 'todo' }
    ],
    activeLessonId: 'dockerfile',
    runners: {
      dockerfile: {
        id: 'dockerfile',
        title: 'Read and write a Dockerfile',
        minutes: 22,
        objective: 'Read a Dockerfile line by line, explain where its cache breaks, and write a small production-ready multi-stage build.',
        why: {
          summary: 'The Dockerfile is where a service stops being “code on my laptop” and becomes an artifact you can ship the same way everywhere. Reading one fluently is the difference between guessing at a build and fixing it in minutes.',
          useCases: [
            'A build takes ten minutes because one line busts the cache',
            'The image is 1.2 GB and nobody knows why',
            'Something works in dev and breaks inside the container'
          ],
          whenNot: [
            'Your host builds directly from source on every deploy',
            'You are running a one-off local script — a container adds ceremony with no payoff'
          ]
        },
        pitfalls: { title: 'The classic trap', detail: 'COPY . . before installing dependencies rebuilds node_modules on every source edit.' },
        steps: [
          { type: 'intro', id: 'why', label: 'Why', title: 'Why this matters' },
          {
            type: 'theory',
            id: 'model',
            label: 'Mental model',
            title: 'An image is a recipe; a container is a dish',
            bodyHtml: '<p>A <b>Dockerfile</b> is a build plan. Each instruction creates a <b>layer</b>: an immutable slice of a filesystem. <code>docker build</code> stacks those layers into an <b>image</b>; <code>docker run</code> starts a <b>container</b> from that image, with a thin writable layer on top.</p><p>Docker caches every layer. If the inputs to a layer did not change, the next build reuses it and moves on. Change one file that a <code>COPY</code> sees, and that layer and <b>every layer after it</b> are rebuilt.</p>',
            example: {
              file: 'Dockerfile',
              language: 'dockerfile',
              title: 'A small build plan, read top to bottom',
              code: DOCKERFILE_GOOD,
              explanation: 'The manifest copy and npm ci sit before the source copy on purpose: editing src/server.js breaks the cache at COPY . ., not at npm ci.'
            },
            visual: 'layers'
          },
          {
            type: 'lab',
            kind: 'predict',
            id: 'predict-cache',
            label: 'Predict',
            title: 'What gets rebuilt?',
            promptHtml: '<p>You edit <code>src/server.js</code> and run <code>docker build</code> again. Which layer is the <b>first</b> one whose cache is busted — so it and everything after it is rebuilt?</p>',
            code: { file: 'Dockerfile', language: 'dockerfile', code: DOCKERFILE_GOOD },
            options: [
              { id: 'from', label: '<code>FROM node:22-alpine</code> — the base image changes', reason: 'No. Nothing about the base image changed, so Docker reuses it.' },
              { id: 'manifest', label: '<code>COPY package.json package-lock.json ./</code>', reason: 'Close: that layer depends on the manifest files, and you did not touch them. It stays cached.' },
              { id: 'source', label: '<code>COPY . .</code> — the source copy', reason: 'Right. src/server.js is inside the build context, so COPY . . is the first changed layer; RUN npm run build and everything after it rebuilds too.' },
              { id: 'cmd', label: '<code>CMD ["node", "dist/server.js"]</code>', reason: 'CMD is metadata in the final image. It is created after the source copy and never causes a rebuild by itself.' }
            ],
            correct: 'source',
            explanationHtml: '<p>Docker walks the Dockerfile top to bottom and stops reusing cache at the first changed layer. Everything from <code>COPY . .</code> down rebuilds; <code>npm ci</code> stays cached because the manifest did not change.</p>'
          },
          {
            type: 'lab',
            kind: 'fill',
            id: 'fill-multistage',
            label: 'Fill in',
            title: 'Finish the multi-stage build',
            promptHtml: '<p>The runtime image should start from a small Node image, carry only the built output, and document its port. Fill the three gaps.</p>',
            filename: 'Dockerfile',
            language: 'dockerfile',
            template: 'FROM node:22-alpine AS build\nWORKDIR /app\nCOPY package*.json ./\nRUN npm ci\nCOPY . .\nRUN npm run build\n\nFROM {{runtime}} AS runtime\nWORKDIR /app\nCOPY --from={{stage}} /app/dist ./dist\nCOPY package*.json ./\nRUN npm ci --omit=dev\n{{expose}} 3000\nUSER node\nCMD ["node", "dist/server.js"]',
            blanks: [
              { id: 'runtime', answers: ['node:22-alpine'], size: 16, placeholder: 'image' },
              { id: 'stage', answers: ['build'], size: 7, placeholder: 'stage' },
              { id: 'expose', answers: ['EXPOSE'], size: 9, placeholder: 'instruction' }
            ],
            explanationHtml: '<p><code>FROM node:22-alpine AS runtime</code> starts a clean, small stage; <code>COPY --from=build</code> pulls the compiled output from the stage you named; <code>EXPOSE 3000</code> documents the port (it does not publish it — <code>docker run -p 3000:3000</code> does).</p>'
          },
          {
            type: 'lab',
            kind: 'order',
            id: 'order-cache',
            label: 'Order',
            title: 'Put the lines in a cache-friendly order',
            promptHtml: '<p>Click a line to move it from the pile into your Dockerfile; click it there to send it back. A good order uses the lockfile, installs dependencies before seeing the source, then builds.</p>',
            lines: [
              { id: 'from', text: 'FROM node:22-alpine' },
              { id: 'workdir', text: 'WORKDIR /app' },
              { id: 'copyManifest', text: 'COPY package.json package-lock.json ./' },
              { id: 'npmCi', text: 'RUN npm ci' },
              { id: 'copyAll', text: 'COPY . .' },
              { id: 'build', text: 'RUN npm run build' },
              { id: 'cmd', text: 'CMD ["node", "dist/server.js"]' }
            ],
            correct: ['from', 'workdir', 'copyManifest', 'npmCi', 'copyAll', 'build', 'cmd'],
            initial: ['copyAll', 'from', 'npmCi', 'build', 'workdir', 'cmd', 'copyManifest'],
            explanationHtml: '<p>The manifest copy and <code>npm ci</code> come first so dependency layers survive source edits. <code>COPY . .</code> is the first layer that sees source code; the build follows it, and <code>CMD</code> closes the image.</p>'
          },
          {
            type: 'lab',
            kind: 'build',
            id: 'build-dockerfile',
            label: 'Write',
            title: 'Make this Dockerfile production-ready',
            promptHtml: '<p>The starter works, but it ships everything, rebuilds slowly and runs as root. Rewrite it: a multi-stage build, a small runtime image, dependencies installed from the lockfile before the source is copied, a non-root user, port 3000 exposed, and the built output started with <code>node dist/server.js</code>.</p>',
            filename: 'Dockerfile',
            language: 'dockerfile',
            starter: 'FROM node:22\n\nWORKDIR /app\nCOPY . .\nRUN npm install\nRUN npm run build\n\nEXPOSE 3000\nCMD ["npm", "start"]\n',
            solution: 'FROM node:22-alpine AS build\nWORKDIR /app\nCOPY package.json package-lock.json ./\nRUN npm ci\nCOPY . .\nRUN npm run build\n\nFROM node:22-alpine AS runtime\nWORKDIR /app\nCOPY package.json package-lock.json ./\nRUN npm ci --omit=dev\nCOPY --from=build /app/dist ./dist\nUSER node\nEXPOSE 3000\nCMD ["node", "dist/server.js"]\n',
            checks: [
              { id: 'multistage', label: 'Uses a second build stage', test: function (t) { return (t.match(/^\s*FROM\b/gim) || []).length >= 2 && /\bAS\s+[a-z0-9_-]+/i.test(t); } },
              { id: 'small-runtime', label: 'Runtime starts from a small image (alpine or slim)', test: function (t) { const m = [...t.matchAll(/^\s*FROM\s+(\S+)(?:\s+AS\s+(\S+))?/gim)]; if (!m.length) return false; return /(alpine|slim)/i.test(m[m.length - 1][1]); } },
              { id: 'deps-first', label: 'Copies package files and installs before copying the source', test: function (t) { const pkg = t.search(/^\s*COPY\s+[^\n]*package[^\n]*/im); const inst = t.search(/^\s*RUN\s+npm\s+ci\b/im); const src = t.search(/^\s*COPY\s+\.\s+/m); return pkg >= 0 && inst > pkg && (src < 0 || inst < src); } },
              { id: 'non-root', label: 'Runs the app as a non-root user', test: function (t) { return /^\s*USER\s+(?!root\b)\S+/im.test(t); } },
              { id: 'port', label: 'Exposes port 3000', test: function (t) { return /^\s*EXPOSE\s+3000\b/im.test(t); } },
              { id: 'built-output', label: 'Starts the built output with node dist/server.js', test: function (t) { return /CMD\s+\[\s*"node"\s*,\s*"dist\/server\.js"\s*\]/i.test(t) || /^\s*CMD\s+node\s+dist\/server\.js\s*$/im.test(t); } }
            ],
            explanationHtml: '<p>Two stages split two jobs: the build stage needs dev dependencies and the whole source; the runtime stage needs the compiled output and production dependencies only. Copying the manifests first keeps <code>npm ci</code> cached while you edit source files.</p>'
          },
          {
            type: 'lab',
            kind: 'guided',
            id: 'guided-local',
            required: false,
            label: 'Try locally',
            title: 'Build and run it on your machine',
            promptHtml: '<p>If Docker is installed, run the image you just wrote. Lume prepares these files in <code>.lantern/lume/labs/devops-for-developers/02-dockerfile/</code>:</p>',
            files: [
              { path: 'Dockerfile', note: 'the model solution from the last step' },
              { path: 'package.json', note: 'start script: node dist/server.js' },
              { path: 'dist/server.js', note: 'prints “hello from a container”' }
            ],
            steps: [
              { text: 'Open the lab folder', cmd: 'cd .lantern/lume/labs/devops-for-developers/02-dockerfile' },
              { text: 'Build the image', cmd: 'docker build -t lume/demo .' },
              { text: 'Run it in the foreground', cmd: 'docker run --rm -p 3000:3000 lume/demo' },
              { text: 'From a second terminal, call it', cmd: 'curl http://localhost:3000' }
            ],
            expected: 'hello from a container',
            checkLabels: ['The build finished without errors', 'curl printed “hello from a container”'],
            explanationHtml: '<p>Optional: skip it if Docker is not installed. If something fails, attach the build output and ask the examiner — the Dockerfile is already in your workspace.</p>'
          },
          {
            type: 'lab',
            kind: 'explain',
            id: 'explain-cache',
            label: 'Explain',
            title: 'Why copy package.json before the source?',
            promptHtml: '<p>In your own words: why does copying <code>package.json</code> and <code>package-lock.json</code> before <code>COPY . .</code> make rebuilds faster? A colleague who has never read a Dockerfile should follow your answer.</p>',
            rubricTitle: 'A strong answer mentions',
            rubric: [
              'Docker caches each layer and reuses it when its inputs did not change',
              'Editing source code only invalidates layers from COPY . . onward',
              'Dependencies stay cached because the manifest files were copied and installed first'
            ],
            placeholder: 'In my own words…',
            examinerReplyHtml: '<p>You have the right core: the manifest layer stays warm while source changes. To make it complete for a beginner, add <em>why</em> the cache stops at <code>COPY . .</code> — that layer’s input set changed, so every layer after it is rebuilt.</p><p>Try folding in one concrete example: “I edited <code>src/server.js</code>, so <code>npm ci</code> was reused and only the build steps ran again.”</p>'
          },
          {
            type: 'done',
            id: 'done',
            label: 'Done',
            title: 'You can read a Dockerfile now',
            bodyHtml: '<p>You can explain what each line does, where the cache breaks, and how a multi-stage build keeps the runtime image small.</p>',
            takeaways: [
              'Layers are cached until the first changed input, then everything after it rebuilds',
              'Copy manifests before source so dependency installs stay cached',
              'Multi-stage builds separate build tools from what ships',
              'EXPOSE documents a port; -p publishes it'
            ],
            next: 'Compose your local stack'
          }
        ]
      }
    }
  };

  const rust = {
    id: 'rust-for-typescript-developers',
    domain: 'Language',
    eyebrow: 'Curated path · Language',
    title: 'Rust for TypeScript developers',
    summary: 'Skip the syntax tour. Learn the four ideas that make Rust feel different, starting from the TypeScript you already write.',
    minutesLabel: '2h 00m',
    level: 'Practitioner',
    localeLabel: 'English',
    progressLabel: 'Not started',
    doneCount: 0,
    outcomes: [
      'Explain ownership and borrowing with a mental model you can defend',
      'Translate TypeScript unions and narrowing into Rust enums and Result',
      'Know when Rust is the right tool — and when it is not'
    ],
    why: {
      summary: 'If you already write TypeScript, the syntax of Rust is not the hard part. The hard part is a compiler that tracks who owns every value. This path starts from what you know and builds that model with small, checkable steps.',
      useCases: [
        'You are reading or reviewing Rust code in a repo',
        'You want compile-time guarantees without a garbage collector',
        'You are deciding whether Rust fits a service or CLI'
      ],
      whenNot: [
        'You only need a quick script — TypeScript or Python will get there faster',
        'Your team has no Rust experience and no reason to take on the learning cost yet'
      ]
    },
    lessons: [
      { id: 'ownership', n: '01', title: 'Ownership is a contract', minutes: 24, status: 'current' },
      { id: 'borrowing', n: '02', title: 'Move, borrow, and the borrow checker', minutes: 27, status: 'todo' },
      { id: 'enums', n: '03', title: 'Enums and Result instead of unions', minutes: 25, status: 'todo' },
      { id: 'traits', n: '04', title: 'Traits and iterators', minutes: 23, status: 'todo' },
      { id: 'fit', n: '05', title: 'When Rust is the wrong tool', minutes: 21, status: 'todo' }
    ],
    activeLessonId: 'ownership',
    runners: {
      ownership: {
        id: 'ownership',
        title: 'Ownership is a contract',
        minutes: 24,
        objective: 'Explain what ownership means in Rust and why a moved value stops being usable.',
        why: {
          summary: 'Every Rust program you read is shaped by one rule: each value has a single owner. Once you can spot a move, borrow-checker errors stop reading like a compiler rant and start reading like a proof.',
          useCases: [
            'A value you passed to a function is no longer usable afterward',
            'You want to understand why the compiler asks you to clone or borrow',
            'You are comparing Rust’s cost model with a garbage-collected runtime'
          ],
          whenNot: [
            'You are only skimming Rust examples for a design decision — borrowed concepts are enough',
            'You have not written much TypeScript: the comparison will click later'
          ]
        },
        pitfalls: { title: 'The classic trap', detail: 'let b = a does not copy a String; it moves ownership, so a stops being usable.' },
        steps: [
          { type: 'intro', id: 'why', label: 'Why', title: 'Why this matters' },
          {
            type: 'theory',
            id: 'model',
            label: 'Mental model',
            title: 'Every value has exactly one owner',
            bodyHtml: '<p>In TypeScript the garbage collector keeps an object alive as long as anything points at it. In Rust every value has <b>one owner</b> — a variable. When the owner goes out of scope the value is freed; when ownership moves, the old variable is no longer usable.</p><p>This is checked at compile time. There is no runtime GC pause and no dangling reference.</p>',
            example: {
              file: 'main.rs',
              language: 'rust',
              title: 'A move, then a use that does not compile',
              code: 'fn main() {\n    let greeting = String::from("hello");\n    let moved = greeting;          // ownership moves to `moved`\n    println!("{}", moved);         // fine\n    // println!("{}", greeting);   // error: value borrowed after move\n}',
              explanation: 'let moved = greeting transfers ownership of the heap string. It does not copy it, so greeting cannot be used afterward.'
            }
          },
          {
            type: 'lab',
            kind: 'predict',
            id: 'predict-move',
            label: 'Predict',
            title: 'Will this compile?',
            promptHtml: '<p>You compile this program with <code>cargo build</code>. What happens?</p>',
            code: { file: 'main.rs', language: 'rust', code: 'fn main() {\n    let a = String::from("lume");\n    let b = a;\n    println!("{}", a);\n    println!("{}", b);\n}' },
            options: [
              { id: 'compiles', label: 'It compiles and prints lume twice', reason: 'No. Assigning a String does not copy the heap data; it moves ownership to b.' },
              { id: 'compile-error', label: 'It fails to compile: value borrowed after move', reason: 'Right. After let b = a, a no longer owns the value, so using a is rejected before any code runs.' },
              { id: 'runtime', label: 'It compiles, then panics at runtime', reason: 'Rust rejects this at compile time; there is no runtime check to panic.' }
            ],
            correct: 'compile-error',
            explanationHtml: '<p>Plain assignment of an owning value like <code>String</code> is a <b>move</b>. For a cheap bitwise copy you need a type that implements <code>Copy</code> (integers, booleans and similar), or an explicit <code>a.clone()</code>.</p>'
          },
          {
            type: 'lab',
            kind: 'explain',
            id: 'explain-ownership',
            label: 'Explain',
            title: 'Why is the moved value unusable?',
            promptHtml: '<p>In your own words: a colleague coming from TypeScript asks why <code>let b = a;</code> stops <code>a</code> — a <code>String</code> — from being used afterwards. What would you tell them?</p>',
            rubricTitle: 'A strong answer mentions',
            rubric: [
              'Assignment of an owning value moves ownership instead of copying',
              'Only one owner at a time; using the old variable would mean two owners',
              'Types with Copy (like integers) copy instead, and clone() is explicit'
            ],
            placeholder: 'In my own words…',
            examinerReplyHtml: '<p>Good start. The key contrast to say out loud: TypeScript tracks references per object and collects them later; Rust tracks one owner per value and checks it at compile time. Saying that a moved value stops being valid for the old variable — not merely that you “should not use it” — makes the rule precise.</p>'
          },
          {
            type: 'done',
            id: 'done',
            label: 'Done',
            title: 'Ownership is a contract with the compiler',
            bodyHtml: '<p>You can now explain why a moved value is unusable and when a type copies instead.</p>',
            takeaways: [
              'Each value has one owner; moving transfers ownership',
              'Copies happen for Copy types or with an explicit clone()',
              'The compiler enforces the rule before your program runs'
            ],
            next: 'Move, borrow, and the borrow checker'
          }
        ]
      }
    }
  };

  window.LUME_DATA = {
    paths: [devops, rust],
    review: {
      cards: [
        { id: 'cache', front: 'You change src/app.js after COPY . . in a Dockerfile. Which layers rebuild?', back: 'COPY . . and every layer after it. FROM, WORKDIR, the manifest copy and npm ci stay cached.' },
        { id: 'k8s', front: 'Name one clear sign that a team does not need Kubernetes yet.', back: 'A single service (or a few) on one machine, no independent scaling or self-healing requirement — Compose or one managed service is enough.' }
      ]
    }
  };
})();