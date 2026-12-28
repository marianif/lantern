/* Lume content schema, validation, checks, review and profile helpers.
 * Shared by the sandboxed plugin UI (window.LumeSchema) and Node tests (module.exports).
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LumeSchema = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var LEVELS = [
    { value: 0, short: 'Never', hint: 'Never heard of it' },
    { value: 1, short: 'Recognize', hint: 'You know it when you hear it' },
    { value: 2, short: 'Explain', hint: 'You can put it in your own words' },
    { value: 3, short: 'Use', hint: 'You can do the task' },
    { value: 4, short: 'Decide', hint: 'You choose and debug it' }
  ];
  var LADDER_DAYS = [1, 3, 7, 21];
  var DAY_MS = 24 * 60 * 60 * 1000;
  var DOMAINS = ['language', 'devops', 'data', 'security', 'testing', 'architecture', 'networking', 'other'];
  var LAB_KINDS = ['scenario', 'predict', 'diagnose', 'order', 'fill', 'build', 'explain', 'guided'];
  var ALL_LAB_KINDS = LAB_KINDS.concat(['pushback']);
  var SLUG_RE = /^[a-z0-9][a-z0-9-]{1,47}$/;
  var SHORT_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;

  function isObj(v) { return typeof v === 'object' && v !== null && !Array.isArray(v); }
  function slug(v) { return typeof v === 'string' && SLUG_RE.test(v); }
  function isInt(v) { return typeof v === 'number' && Number.isInteger(v); }

  /* ---------- markdown-lite (safe: escapes first, renders paragraphs, bullets, bold, inline code) ---------- */
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function inlineMd(text) {
    var escaped = escapeHtml(String(text == null ? '' : text));
    return escaped.replace(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/g, function (token) {
      if (token.charAt(0) === '`') return '<code>' + token.slice(1, -1) + '</code>';
      return '<strong>' + token.slice(2, -2) + '</strong>';
    });
  }
  function rich(md) {
    var text = String(md == null ? '' : md).replace(/\r\n/g, '\n').trim();
    if (!text) return '';
    return text.split(/\n{2,}/).map(function (block) {
      var lines = block.split('\n');
      var allBullets = lines.length > 0 && lines.every(function (l) { return /^\s*-\s+/.test(l); });
      if (allBullets) {
        return '<ul>' + lines.map(function (l) { return '<li>' + inlineMd(l.replace(/^\s*-\s+/, '')) + '</li>'; }).join('') + '</ul>';
      }
      return '<p>' + inlineMd(block).replace(/\n/g, '<br>') + '</p>';
    }).join('');
  }
  function plainMd(md) {
    return String(md == null ? '' : md).replace(/`/g, '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
  }

  /* ---------- checks for build labs ---------- */
  function normalizeFlags(flags) {
    if (flags === undefined || flags === null) return { flags: '' };
    if (typeof flags !== 'string' || !/^[imsuy]*$/.test(flags) || new Set(flags).size !== flags.length) {
      return { error: 'flags must be unique characters from imsuy.' };
    }
    return { flags: flags };
  }
  function compileRegex(pattern, flags, label, errors) {
    if (typeof pattern !== 'string' || !pattern) { errors.push(label + ' needs a pattern.'); return null; }
    if (pattern.length > 400) { errors.push(label + ' pattern is too long.'); return null; }
    var f = normalizeFlags(flags);
    if (f.error) { errors.push(label + ': ' + f.error); return null; }
    try { return new RegExp(pattern, f.flags); } catch (e) { errors.push(label + ' regex is invalid.'); return null; }
  }
  function normalizeCheck(raw, path, errors, depth) {
    if (!isObj(raw)) { errors.push(path + ' must be an object.'); return null; }
    if (!slug(raw.id)) errors.push(path + ' needs a kebab-case id.');
    if (typeof raw.label !== 'string' || !raw.label.trim() || raw.label.length > 140) errors.push(path + ' needs a label (≤140).');
    var kind = raw.kind;
    var out = { id: raw.id, label: typeof raw.label === 'string' ? raw.label.trim() : '', kind: kind };
    if (kind === 'regex' || kind === 'absent') {
      if (!compileRegex(raw.pattern, raw.flags, path, errors)) return null;
      out.pattern = raw.pattern; out.flags = normalizeFlags(raw.flags).flags || '';
    } else if (kind === 'count') {
      if (!compileRegex(raw.pattern, raw.flags, path, errors)) return null;
      if (raw.min === undefined && raw.max === undefined) errors.push(path + ' needs min or max.');
      if (raw.min !== undefined && (!isInt(raw.min) || raw.min < 0 || raw.min > 30)) errors.push(path + ' min must be 0–30.');
      if (raw.max !== undefined && (!isInt(raw.max) || raw.max < 0 || raw.max > 30)) errors.push(path + ' max must be 0–30.');
      if (isInt(raw.min) && isInt(raw.max) && raw.min > raw.max) errors.push(path + ' min cannot exceed max.');
      out.pattern = raw.pattern; out.flags = normalizeFlags(raw.flags).flags || '';
      if (raw.min !== undefined) out.min = raw.min;
      if (raw.max !== undefined) out.max = raw.max;
    } else if (kind === 'order') {
      if (!Array.isArray(raw.patterns) || raw.patterns.length < 2 || raw.patterns.length > 6) { errors.push(path + ' order needs 2–6 patterns.'); return null; }
      out.patterns = [];
      raw.patterns.forEach(function (p, i) {
        if (!isObj(p)) { errors.push(path + '.patterns[' + i + '] must be an object.'); return; }
        if (!compileRegex(p.pattern, p.flags, path + '.patterns[' + i + ']', errors)) return;
        out.patterns.push({ pattern: p.pattern, flags: normalizeFlags(p.flags).flags || '' });
      });
      if (out.patterns.length !== raw.patterns.length) return null;
    } else if (kind === 'lastMatch') {
      if (!compileRegex(raw.pattern, raw.flags, path, errors)) return null;
      if (!compileRegex(raw.accept, '', path + '.accept', errors)) return null;
      out.pattern = raw.pattern; out.accept = raw.accept; out.flags = normalizeFlags(raw.flags).flags || '';
    } else if (kind === 'all') {
      if ((depth || 0) >= 2) { errors.push(path + ' nests all-checks too deeply.'); return null; }
      if (!Array.isArray(raw.checks) || raw.checks.length < 1 || raw.checks.length > 6) { errors.push(path + ' all needs 1–6 checks.'); return null; }
      out.checks = raw.checks.map(function (c, i) { return normalizeCheck(c, path + '.checks[' + i + ']', errors, (depth || 0) + 1); }).filter(Boolean);
      if (out.checks.length !== raw.checks.length) return null;
    } else {
      errors.push(path + ' has an unknown check kind: ' + String(kind));
      return null;
    }
    return out;
  }
  function evaluateCheck(spec, text) {
    var s = String(text || '');
    try {
      if (spec.kind === 'regex') return new RegExp(spec.pattern, spec.flags || '').test(s);
      if (spec.kind === 'absent') return !new RegExp(spec.pattern, spec.flags || '').test(s);
      if (spec.kind === 'count') {
        var flags = (spec.flags || '');
        if (flags.indexOf('g') === -1) flags += 'g';
        var matches = s.match(new RegExp(spec.pattern, flags)) || [];
        if (spec.min !== undefined && matches.length < spec.min) return false;
        if (spec.max !== undefined && matches.length > spec.max) return false;
        return true;
      }
      if (spec.kind === 'order') {
        var cursor = 0;
        for (var i = 0; i < spec.patterns.length; i += 1) {
          var p = spec.patterns[i];
          var re = new RegExp(p.pattern, p.flags || '');
          var m = re.exec(s.slice(cursor));
          if (!m) return false;
          cursor += m.index + Math.max(m[0].length, 1);
        }
        return true;
      }
      if (spec.kind === 'lastMatch') {
        var gflags = (spec.flags || '');
        if (gflags.indexOf('g') === -1) gflags += 'g';
        var all = [];
        var allRe = new RegExp(spec.pattern, gflags);
        var match;
        while ((match = allRe.exec(s)) !== null) {
          all.push(match[0]);
          if (match[0].length === 0) allRe.lastIndex += 1;
        }
        if (!all.length) return false;
        return new RegExp(spec.accept, '').test(all[all.length - 1]);
      }
      if (spec.kind === 'all') return spec.checks.every(function (c) { return evaluateCheck(c, s); });
    } catch (e) {
      return false;
    }
    return false;
  }
  function evaluateChecks(checks, text) {
    return (checks || []).map(function (c) { return evaluateCheck(c, text); });
  }

  /* ---------- content validation ---------- */
  function normalizeString(v, max, label, errors, opts) {
    opts = opts || {};
    if (typeof v !== 'string') { errors.push(label + ' must be a string.'); return ''; }
    var out = opts.trim === false ? v : v.trim();
    if (!opts.allowEmpty && !out) errors.push(label + ' cannot be empty.');
    if (out.length > max) errors.push(label + ' is longer than ' + max + ' characters.');
    return out;
  }
  function normalizeStringList(v, min, max, maxLen, label, errors, allowEmptyItem) {
    if (!Array.isArray(v) || v.length < min || v.length > max) { errors.push(label + ' must list ' + min + '–' + max + ' items.'); return []; }
    var out = [];
    v.forEach(function (item, i) {
      if (typeof item !== 'string') { errors.push(label + '[' + i + '] must be a string.'); return; }
      var t = item.trim();
      if (!t && !allowEmptyItem) { errors.push(label + '[' + i + '] cannot be empty.'); return; }
      if (t.length > maxLen) { errors.push(label + '[' + i + '] is longer than ' + maxLen + ' characters.'); return; }
      out.push(t);
    });
    return out;
  }
  function normalizeWhy(raw, label, errors) {
    if (!isObj(raw)) { errors.push(label + ' must be an object with summary, useCases and whenNot.'); return { summary: '', useCases: [], whenNot: [] }; }
    return {
      summary: normalizeString(raw.summary, 900, label + '.summary', errors),
      useCases: normalizeStringList(raw.useCases, 1, 6, 300, label + '.useCases', errors),
      whenNot: normalizeStringList(raw.whenNot, 1, 6, 300, label + '.whenNot', errors)
    };
  }
  function normalizeCode(raw, label, errors) {
    if (!isObj(raw)) { errors.push(label + ' must be an object with file, language and code.'); return { file: '', language: 'text', code: '' }; }
    return {
      file: normalizeString(raw.file, 80, label + '.file', errors),
      language: typeof raw.language === 'string' && raw.language.trim() ? raw.language.trim().slice(0, 24) : 'text',
      code: typeof raw.code === 'string' && raw.code.trim() ? raw.code : (errors.push(label + '.code cannot be empty.'), '')
    };
  }
  function normalizeOptions(list, correctValue, label, errors) {
    if (!Array.isArray(list) || list.length < 2 || list.length > 6) { errors.push(label + ' must list 2–6 options.'); return { options: [], correct: '' }; }
    var seen = {};
    var options = [];
    list.forEach(function (o, i) {
      if (!isObj(o)) { errors.push(label + '[' + i + '] must be an object.'); return; }
      if (!slug(o.id)) errors.push(label + '[' + i + '] needs a kebab-case id.');
      if (seen[o.id]) errors.push(label + ' has a duplicate option id "' + o.id + '".');
      seen[o.id] = true;
      var item = { id: o.id, text: normalizeString(o.text, 260, label + '[' + i + '].text', errors) };
      if (o.reason !== undefined) item.reason = normalizeString(o.reason, 400, label + '[' + i + '].reason', errors);
      options.push(item);
    });
    var correct = typeof correctValue === 'string' ? correctValue : '';
    if (!correct || !seen[correct]) errors.push(label + '.correct must name one of the option ids.');
    return { options: options, correct: correct };
  }
  function normalizeLabFields(raw, kind, label, out, errors) {
    if (kind === 'scenario' || kind === 'predict' || kind === 'diagnose') {
      var choice = normalizeOptions(raw.options, raw.correct, label + '.options', errors);
      out.options = choice.options;
      out.correct = choice.correct;
      if (kind === 'predict' || raw.code !== undefined) out.code = normalizeCode(raw.code, label + '.code', errors);
      if (kind === 'diagnose' && raw.code === undefined) out.noCode = true;
    } else if (kind === 'order') {
      if (!Array.isArray(raw.lines) || raw.lines.length < 3 || raw.lines.length > 10) { errors.push(label + '.lines must list 3–10 lines.'); out.lines = []; }
      else {
        out.lines = raw.lines.map(function (line, i) {
          if (!isObj(line)) { errors.push(label + '.lines[' + i + '] must be an object.'); return { id: '', text: '' }; }
          if (!slug(line.id)) errors.push(label + '.lines[' + i + '] needs a kebab-case id.');
          return { id: line.id, text: normalizeString(line.text, 220, label + '.lines[' + i + '].text', errors) };
        });
      }
      var ids = out.lines.map(function (l) { return l.id; });
      function isPermutation(list) {
        if (!Array.isArray(list) || list.length !== ids.length) return false;
        var copy = list.slice().sort(); var sorted = ids.slice().sort();
        return copy.every(function (x, i) { return x === sorted[i]; });
      }
      if (!isPermutation(raw.correct)) errors.push(label + '.correct must list every line id exactly once.');
      out.correct = Array.isArray(raw.correct) ? raw.correct.slice() : [];
      out.initial = raw.initial === undefined ? out.correct.slice() : (isPermutation(raw.initial) ? raw.initial.slice() : (errors.push(label + '.initial must be a permutation of the line ids.'), out.correct.slice()));
    } else if (kind === 'fill') {
      out.filename = normalizeString(raw.filename, 80, label + '.filename', errors);
      out.language = typeof raw.language === 'string' ? raw.language.trim().slice(0, 24) : 'text';
      out.template = typeof raw.template === 'string' && raw.template.trim() ? raw.template : (errors.push(label + '.template cannot be empty.'), '');
      if (out.template.length > 4000) errors.push(label + '.template is longer than 4000.');
      if (!Array.isArray(raw.blanks) || raw.blanks.length < 1 || raw.blanks.length > 6) { errors.push(label + '.blanks must list 1–6 blanks.'); out.blanks = []; return; }
      var blankIds = {};
      out.blanks = raw.blanks.map(function (b, i) {
        if (!isObj(b)) { errors.push(label + '.blanks[' + i + '] must be an object.'); return { id: '', answers: [] }; }
        if (!slug(b.id)) errors.push(label + '.blanks[' + i + '] needs a kebab-case id.');
        if (blankIds[b.id]) errors.push(label + ' has a duplicate blank id "' + b.id + '".');
        blankIds[b.id] = true;
        var answers = normalizeStringList(b.answers, 1, 4, 80, label + '.blanks[' + i + '].answers', errors);
        return {
          id: b.id, answers: answers,
          size: isInt(b.size) && b.size >= 4 && b.size <= 40 ? b.size : 10,
          placeholder: typeof b.placeholder === 'string' ? b.placeholder.slice(0, 24) : ''
        };
      });
      var placeholderIds = {};
      (out.template.match(/\{\{([a-z0-9-]+)\}\}/g) || []).forEach(function (token) { placeholderIds[token.slice(2, -2)] = true; });
      Object.keys(placeholderIds).forEach(function (id) { if (!blankIds[id]) errors.push(label + ' template uses unknown blank {{' + id + '}}.'); });
      Object.keys(blankIds).forEach(function (id) { if (!placeholderIds[id]) errors.push(label + ' blank "' + id + '" is not used in template.'); });
    } else if (kind === 'build') {
      out.filename = normalizeString(raw.filename, 80, label + '.filename', errors);
      out.language = typeof raw.language === 'string' ? raw.language.trim().slice(0, 24) : 'text';
      out.starter = typeof raw.starter === 'string' ? raw.starter : (errors.push(label + '.starter must be a string.'), '');
      if (out.starter.length > 8000) errors.push(label + '.starter is longer than 8000.');
      if (raw.solution !== undefined) {
        out.solution = typeof raw.solution === 'string' ? raw.solution : '';
        if (out.solution.length > 8000) errors.push(label + '.solution is longer than 8000.');
      }
      if (!Array.isArray(raw.checks) || raw.checks.length < 1 || raw.checks.length > 8) { errors.push(label + '.checks must list 1–8 checks.'); out.checks = []; }
      else out.checks = raw.checks.map(function (c, i) { return normalizeCheck(c, label + '.checks[' + i + ']', errors, 0); }).filter(Boolean);
    } else if (kind === 'explain') {
      out.rubricTitle = normalizeString(raw.rubricTitle || 'A strong answer mentions', 80, label + '.rubricTitle', errors);
      out.rubric = normalizeStringList(raw.rubric, 2, 6, 240, label + '.rubric', errors);
      out.placeholder = typeof raw.placeholder === 'string' && raw.placeholder.trim() ? raw.placeholder.trim().slice(0, 80) : 'In your own words…';
    } else if (kind === 'guided') {
      out.required = false;
      if (!Array.isArray(raw.files) || raw.files.length < 1 || raw.files.length > 8) { errors.push(label + '.files must list 1–8 files.'); out.files = []; }
      else {
        out.files = raw.files.map(function (f, i) {
          if (!isObj(f)) { errors.push(label + '.files[' + i + '] must be an object.'); return { path: '', note: '', content: '' }; }
          var p = normalizeString(f.path, 120, label + '.files[' + i + '].path', errors);
          if (p && (p.charAt(0) === '/' || p.indexOf('\\') !== -1 || p.split('/').some(function (seg) { return !seg || seg === '.' || seg === '..' || !/^[A-Za-z0-9_.-]+$/.test(seg); }))) errors.push(label + '.files[' + i + '].path must be a safe relative path.');
          return {
            path: p,
            note: typeof f.note === 'string' ? f.note.trim().slice(0, 160) : '',
            content: typeof f.content === 'string' ? f.content : (errors.push(label + '.files[' + i + '].content must be a string.'), '')
          };
        });
      }
      if (!Array.isArray(raw.steps) || raw.steps.length < 1 || raw.steps.length > 8) { errors.push(label + '.steps must list 1–8 steps.'); out.steps = []; }
      else out.steps = raw.steps.map(function (s, i) {
        if (!isObj(s)) { errors.push(label + '.steps[' + i + '] must be an object.'); return { text: '', cmd: '' }; }
        return { text: normalizeString(s.text, 220, label + '.steps[' + i + '].text', errors), cmd: normalizeString(s.cmd, 320, label + '.steps[' + i + '].cmd', errors) };
      });
      out.expected = normalizeString(raw.expected, 500, label + '.expected', errors);
      out.checkLabels = normalizeStringList(raw.checkLabels, 1, 4, 140, label + '.checkLabels', errors);
    } else if (kind === 'pushback') {
      if (!isObj(raw.scenario)) { errors.push(label + '.scenario must be an object.'); out.scenario = { chip: '', title: '', role: '' }; }
      else out.scenario = {
        chip: normalizeString(raw.scenario.chip, 80, label + '.scenario.chip', errors),
        title: normalizeString(raw.scenario.title, 120, label + '.scenario.title', errors),
        role: normalizeString(raw.scenario.role, 160, label + '.scenario.role', errors)
      };
      if (!Array.isArray(raw.evidence) || raw.evidence.length < 1 || raw.evidence.length > 5) { errors.push(label + '.evidence must list 1–5 items.'); out.evidence = []; }
      else out.evidence = raw.evidence.map(function (e, i) {
        if (!isObj(e)) { errors.push(label + '.evidence[' + i + '] must be an object.'); return { id: '', label: '', source: '', text: '' }; }
        if (!slug(e.id)) errors.push(label + '.evidence[' + i + '] needs a kebab-case id.');
        return {
          id: e.id,
          label: normalizeString(e.label, 80, label + '.evidence[' + i + '].label', errors),
          source: normalizeString(e.source, 80, label + '.evidence[' + i + '].source', errors),
          text: normalizeString(e.text, 360, label + '.evidence[' + i + '].text', errors)
        };
      });
      if (!Array.isArray(raw.turns) || raw.turns.length < 1 || raw.turns.length > 5) { errors.push(label + '.turns must list 1–5 turns.'); out.turns = []; }
      else out.turns = raw.turns.map(function (t, ti) {
        if (!isObj(t)) { errors.push(label + '.turns[' + ti + '] must be an object.'); return { vendor: '', options: [] }; }
        var options = [];
        if (!Array.isArray(t.options) || t.options.length < 2 || t.options.length > 5) errors.push(label + '.turns[' + ti + '].options must list 2–5 options.');
        else t.options.forEach(function (o, oi) {
          if (!isObj(o)) { errors.push(label + '.turns[' + ti + '].options[' + oi + '] must be an object.'); return; }
          if (!slug(o.id)) errors.push(label + '.turns[' + ti + '].options[' + oi + '] needs a kebab-case id.');
          if (['strong', 'ok', 'weak'].indexOf(o.kind) === -1) errors.push(label + '.turns[' + ti + '].options[' + oi + '].kind must be strong, ok or weak.');
          options.push({
            id: o.id,
            text: normalizeString(o.text, 360, label + '.turns[' + ti + '].options[' + oi + '].text', errors),
            kind: o.kind,
            note: normalizeString(o.note, 300, label + '.turns[' + ti + '].options[' + oi + '].note', errors)
          });
        });
        return { vendor: normalizeString(t.vendor, 420, label + '.turns[' + ti + '].vendor', errors), options: options };
      });
      if (!isObj(raw.debrief)) { errors.push(label + '.debrief must be an object.'); out.debrief = { didWell: [], saySooner: '', groundTruth: '', keepFacts: [] }; }
      else out.debrief = {
        didWell: normalizeStringList(raw.debrief.didWell, 1, 4, 220, label + '.debrief.didWell', errors),
        saySooner: normalizeString(raw.debrief.saySooner, 320, label + '.debrief.saySooner', errors),
        groundTruth: normalizeString(raw.debrief.groundTruth, 600, label + '.debrief.groundTruth', errors),
        keepFacts: normalizeStringList(raw.debrief.keepFacts, 1, 4, 180, label + '.debrief.keepFacts', errors)
      };
      if (raw.live !== undefined) {
        if (!isObj(raw.live)) errors.push(label + '.live must be an object.');
        else out.live = { label: normalizeString(raw.live.label || 'Play it live with the sparring partner', 80, label + '.live.label', errors), opening: normalizeString(raw.live.opening, 700, label + '.live.opening', errors) };
      }
    } else {
      errors.push(label + ' has an unknown lab kind: ' + String(kind));
    }
  }
  function normalizeBlock(raw, label, errors, opts) {
    if (!isObj(raw)) { errors.push(label + ' must be an object.'); return null; }
    if (!slug(raw.id)) errors.push(label + ' needs a kebab-case id.');
    if (raw.type === 'theory') {
      var theory = { type: 'theory', id: raw.id, title: normalizeString(raw.title, 140, label + '.title', errors), body: normalizeString(raw.body, 5000, label + '.body', errors) };
      if (typeof raw.label === 'string' && raw.label.trim()) theory.label = raw.label.trim().slice(0, 40);
      if (raw.example !== undefined) {
        if (!isObj(raw.example)) errors.push(label + '.example must be an object.');
        else {
          theory.example = {
            title: typeof raw.example.title === 'string' ? raw.example.title.trim().slice(0, 140) : '',
            file: normalizeString(raw.example.file, 80, label + '.example.file', errors),
            language: typeof raw.example.language === 'string' ? raw.example.language.trim().slice(0, 24) : 'text',
            code: typeof raw.example.code === 'string' && raw.example.code.trim() ? raw.example.code : (errors.push(label + '.example.code cannot be empty.'), ''),
            explanation: normalizeString(raw.example.explanation, 600, label + '.example.explanation', errors)
          };
        }
      }
      if (raw.visual !== undefined && raw.visual !== null) {
        if (['layers', 'sa'].indexOf(raw.visual) === -1) errors.push(label + '.visual must be layers, sa or null.');
        else theory.visual = raw.visual;
      }
      return theory;
    }
    if (raw.type === 'lab') {
      var kind = raw.kind;
      if (ALL_LAB_KINDS.indexOf(kind) === -1) { errors.push(label + ' has an unknown lab kind: ' + String(kind)); return null; }
      if (opts && opts.source === 'generated' && kind === 'pushback') { errors.push(label + ' pushback labs are curated only.'); return null; }
      var lab = {
        type: 'lab', id: raw.id, kind: kind,
        prompt: normalizeString(raw.prompt, 1600, label + '.prompt', errors),
        explanation: typeof raw.explanation === 'string' ? raw.explanation.trim().slice(0, 1800) : '',
        required: kind === 'guided' ? false : (raw.required !== undefined ? raw.required !== false : true)
      };
      if (raw.required === true && kind === 'guided') lab.required = true;
      if (typeof raw.title === 'string' && raw.title.trim()) lab.title = raw.title.trim().slice(0, 140);
      if (typeof raw.label === 'string' && raw.label.trim()) lab.label = raw.label.trim().slice(0, 40);
      normalizeLabFields(raw, kind, label, lab, errors);
      return lab;
    }
    errors.push(label + '.type must be theory or lab.');
    return null;
  }
  function normalizeReviewCard(raw, label, errors) {
    if (!isObj(raw)) { errors.push(label + ' must be an object.'); return null; }
    if (!slug(raw.id)) errors.push(label + ' needs a kebab-case id.');
    return {
      id: raw.id,
      front: normalizeString(raw.front, 260, label + '.front', errors),
      back: normalizeString(raw.back, 700, label + '.back', errors)
    };
  }
  function normalizeLesson(raw, label, errors, cardIds, opts) {
    if (!isObj(raw)) { errors.push(label + ' must be an object.'); return null; }
    if (!slug(raw.id)) errors.push(label + '.id must be a kebab-case slug.');
    var lesson = {
      id: raw.id,
      title: normalizeString(raw.title, 100, label + '.title', errors),
      objective: normalizeString(raw.objective, 320, label + '.objective', errors),
      minutes: isInt(raw.minutes) && raw.minutes >= 5 && raw.minutes <= 120 ? raw.minutes : (errors.push(label + '.minutes must be 5–120.'), 15),
      why: normalizeWhy(raw.why, label + '.why', errors),
      pitfalls: [],
      concepts: [],
      blocks: [],
      reviewCards: []
    };
    if (Array.isArray(raw.prerequisites)) lesson.prerequisites = raw.prerequisites.filter(function (x) { return typeof x === 'string' && x.trim(); }).map(function (x) { return x.trim().slice(0, 80); });
    if (Array.isArray(raw.pitfalls) && raw.pitfalls.length >= 1 && raw.pitfalls.length <= 5) {
      lesson.pitfalls = raw.pitfalls.map(function (p, i) {
        if (!isObj(p)) { errors.push(label + '.pitfalls[' + i + '] must be an object.'); return { title: '', detail: '' }; }
        return { title: normalizeString(p.title, 100, label + '.pitfalls[' + i + '].title', errors), detail: normalizeString(p.detail, 400, label + '.pitfalls[' + i + '].detail', errors) };
      });
    } else errors.push(label + '.pitfalls must list 1–5 items.');
    if (raw.concepts !== undefined) {
      if (!Array.isArray(raw.concepts) || raw.concepts.length > 12) errors.push(label + '.concepts must be an array of at most 12 slugs.');
      else raw.concepts.forEach(function (c, i) { if (!slug(c)) errors.push(label + '.concepts[' + i + '] must be a kebab-case slug.'); else lesson.concepts.push(c); });
    }
    if (!Array.isArray(raw.blocks) || raw.blocks.length < 1 || raw.blocks.length > 12) errors.push(label + '.blocks must list 1–12 blocks.');
    else {
      var blockIds = {};
      raw.blocks.forEach(function (b, i) {
        if (isObj(b) && blockIds[b.id]) errors.push(label + ' has a duplicate block id "' + b.id + '".');
        if (isObj(b)) blockIds[b.id] = true;
        var block = normalizeBlock(b, label + '.blocks[' + i + ']', errors, opts);
        if (block) lesson.blocks.push(block);
      });
      if (lesson.blocks.length !== raw.blocks.length) errors.push(label + ' has invalid blocks.');
    }
    if (!Array.isArray(raw.reviewCards) || raw.reviewCards.length < 1 || raw.reviewCards.length > 6) errors.push(label + '.reviewCards must list 1–6 cards.');
    else {
      raw.reviewCards.forEach(function (c, i) {
        var card = normalizeReviewCard(c, label + '.reviewCards[' + i + ']', errors);
        if (!card) return;
        if (cardIds && cardIds[card.id]) errors.push(label + ' has a duplicate review card id "' + card.id + '".');
        if (cardIds) cardIds[card.id] = true;
        lesson.reviewCards.push(card);
      });
    }
    if (raw.done !== undefined) {
      if (!isObj(raw.done)) errors.push(label + '.done must be an object.');
      else lesson.done = {
        title: normalizeString(raw.done.title || raw.title || '', 120, label + '.done.title', errors),
        body: normalizeString(raw.done.body || '', 700, label + '.done.body', errors),
        takeaways: normalizeStringList(raw.done.takeaways, 1, 6, 220, label + '.done.takeaways', errors)
      };
    }
    return lesson;
  }
  function normalizeTrack(raw, options) {
    options = options || {};
    var errors = [];
    if (!isObj(raw)) return { ok: false, errors: ['A track must be a JSON object.'], track: null };
    if (raw.schemaVersion !== 1) errors.push('schemaVersion must be 1.');
    var forcedSource = options.source || raw.source || 'curated';
    if (['curated', 'generated'].indexOf(forcedSource) === -1) errors.push('source must be curated or generated.');
    var source = forcedSource === 'generated' ? 'generated' : 'curated';
    if (!slug(raw.id)) errors.push('id must be a kebab-case slug.');
    var track = {
      schemaVersion: 1,
      id: raw.id,
      title: normalizeString(raw.title, 90, 'title', errors),
      summary: normalizeString(raw.summary, 700, 'summary', errors),
      domain: DOMAINS.indexOf(raw.domain) !== -1 ? raw.domain : (errors.push('domain must be one of: ' + DOMAINS.join(', ') + '.'), 'other'),
      locale: typeof raw.locale === 'string' && raw.locale.trim() ? raw.locale.trim().slice(0, 12) : 'en',
      level: ['starter', 'practitioner'].indexOf(raw.level) !== -1 ? raw.level : (errors.push('level must be starter or practitioner.'), 'starter'),
      minutes: isInt(raw.minutes) && raw.minutes >= 10 && raw.minutes <= 600 ? raw.minutes : (errors.push('minutes must be 10–600.'), 120),
      source: source,
      outcomes: normalizeStringList(raw.outcomes, 1, 6, 260, 'outcomes', errors),
      why: normalizeWhy(raw.why, 'why', errors),
      lessons: []
    };
    if (!Array.isArray(raw.lessons) || raw.lessons.length < 1 || raw.lessons.length > 12) errors.push('lessons must list 1–12 lessons.');
    else {
      var lessonIds = {};
      var cardIds = {};
      raw.lessons.forEach(function (l, i) {
        if (isObj(l) && lessonIds[l.id]) errors.push('Duplicate lesson id "' + l.id + '".');
        if (isObj(l)) lessonIds[l.id] = true;
        var lesson = normalizeLesson(l, 'lessons[' + i + ']', errors, cardIds, { source: source });
        if (lesson) track.lessons.push(lesson);
      });
    }
    if (source === 'generated' && raw.id === 'devops-for-developers') errors.push('Generated tracks cannot reuse a curated path id.');
    return { ok: errors.length === 0, errors: errors, track: errors.length ? null : track };
  }

  function validateCalibration(raw) {
    var errors = [];
    if (!isObj(raw)) return { ok: false, errors: ['Calibration content must be an object.'], calibration: null };
    if (!Array.isArray(raw.words) || raw.words.length < 1 || raw.words.length > 8) { errors.push('Calibration words must list 1–8 items.'); raw = Object.assign({}, raw, { words: [] }); }
    var wordIds = {};
    var words = raw.words.map(function (w, i) {
      if (!isObj(w)) { errors.push('words[' + i + '] must be an object.'); return { id: '', term: '', context: '', target: 2 }; }
      if (!slug(w.id)) errors.push('words[' + i + '].id must be a slug.');
      if (wordIds[w.id]) errors.push('Duplicate calibration word id "' + w.id + '".');
      wordIds[w.id] = true;
      if (!isInt(w.target) || w.target < 1 || w.target > 4) errors.push('words[' + i + '].target must be 1–4.');
      return {
        id: w.id,
        term: normalizeString(w.term, 60, 'words[' + i + '].term', errors),
        context: normalizeString(w.context, 90, 'words[' + i + '].context', errors),
        target: isInt(w.target) ? w.target : 2
      };
    });
    var probe = { wordId: '', question: '', options: [], correct: '', explanation: '' };
    if (!isObj(raw.probe)) errors.push('Calibration needs a probe.');
    else {
      if (!wordIds[raw.probe.wordId]) errors.push('probe.wordId must name a calibration word.');
      probe.wordId = raw.probe.wordId;
      probe.question = normalizeString(raw.probe.question, 320, 'probe.question', errors);
      var choice = normalizeOptions(raw.probe.options, raw.probe.correct, 'probe.options', errors);
      probe.options = choice.options; probe.correct = choice.correct;
      probe.explanation = normalizeString(raw.probe.explanation, 900, 'probe.explanation', errors);
    }
    var reviewCard = normalizeReviewCard(raw.reviewCard, 'reviewCard', errors);
    var bridgeLesson = normalizeLesson(raw.bridgeLesson, 'bridgeLesson', errors, {}, { source: 'curated' });
    var tables = [];
    if (raw.tables !== undefined) {
      if (!Array.isArray(raw.tables) || raw.tables.length > 6) errors.push('tables must list at most 6 items.');
      else raw.tables.forEach(function (t, i) {
        if (!isObj(t)) { errors.push('tables[' + i + '] must be an object.'); return; }
        tables.push({ id: t.id, title: normalizeString(t.title, 70, 'tables[' + i + '].title', errors), role: normalizeString(t.role, 50, 'tables[' + i + '].role', errors), current: !!t.current });
      });
    }
    return {
      ok: errors.length === 0,
      errors: errors,
      calibration: errors.length ? null : { words: words, probe: probe, reviewCard: reviewCard, bridgeLesson: bridgeLesson, tables: tables }
    };
  }

  /* ---------- review scheduling ---------- */
  function scheduleReview(now) {
    return { step: 0, dueAt: (now || Date.now()) + LADDER_DAYS[0] * DAY_MS };
  }
  function gradeReview(item, grade, now) {
    var stamp = now || Date.now();
    if (grade === 'got') {
      var step = Math.min((item && isInt(item.step) ? item.step : 0) + 1, LADDER_DAYS.length - 1);
      return { step: step, dueAt: stamp + LADDER_DAYS[step] * DAY_MS };
    }
    return { step: 0, dueAt: stamp + LADDER_DAYS[0] * DAY_MS };
  }

  /* ---------- profile summary ---------- */
  function computeProfile(cal, calibration) {
    var levels = (cal && cal.words) || {};
    var words = calibration.words.map(function (w) {
      var level = isInt(levels[w.id]) ? levels[w.id] : 0;
      var isProbe = w.id === calibration.probe.wordId;
      var state = level >= w.target ? 'solid' : 'gap';
      if (isProbe && level >= w.target && cal && cal.probeChecked) {
        if (cal.probeChoice === 'misconception') state = 'check-first';
        else if (cal.probeChoice !== 'correct') state = 'gap';
      }
      return { id: w.id, term: w.term, context: w.context, target: w.target, level: level, state: state, isProbe: isProbe };
    });
    var solid = words.filter(function (w) { return w.state === 'solid'; });
    var gaps = words.filter(function (w) { return w.state === 'gap'; });
    var checkFirst = words.filter(function (w) { return w.state === 'check-first'; });
    var bridge = words.filter(function (w) { return w.id === 'service-account' && w.state === 'gap'; })[0] || null;
    return { words: words, solid: solid, gaps: gaps, checkFirst: checkFirst, bridge: bridge };
  }

  /* Display status for one computeProfile() word: solid, gap, shaky (wrong probe) or pending (probe not checked yet). */
  function profileWordStatus(word, cal) {
    var lv = LEVELS[word.level] ? LEVELS[word.level].short : 'Never';
    var target = LEVELS[word.target] ? LEVELS[word.target].short : String(word.target);
    if (word.state === 'check-first') return { cls: 'shaky', label: 'Shaky · check first' };
    if (word.state === 'solid') {
      if (word.isProbe && word.level >= word.target && cal && !cal.probeChecked) return { cls: 'pending', label: lv + ' · to check' };
      return { cls: 'solid', label: 'Solid · ' + lv };
    }
    return { cls: 'gap', label: lv + ' · goal ' + target };
  }

  return {
    LEVELS: LEVELS, LADDER_DAYS: LADDER_DAYS, DAY_MS: DAY_MS, DOMAINS: DOMAINS, LAB_KINDS: LAB_KINDS, ALL_LAB_KINDS: ALL_LAB_KINDS,
    SLUG_RE: SLUG_RE, SHORT_SLUG_RE: SHORT_SLUG_RE,
    escapeHtml: escapeHtml, inlineMd: inlineMd, rich: rich, plainMd: plainMd,
    evaluateCheck: evaluateCheck, evaluateChecks: evaluateChecks,
    normalizeCheck: normalizeCheck, normalizeTrack: normalizeTrack, validateCalibration: validateCalibration,
    scheduleReview: scheduleReview, gradeReview: gradeReview, computeProfile: computeProfile,
    profileWordStatus: profileWordStatus
  };
});