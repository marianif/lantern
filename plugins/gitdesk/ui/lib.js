/* GitDesk pure helpers: workflow trigger parsing, cron, formatting, dispatch validation and Agent context.
 * Shared by the sandboxed plugin UI (window.GitDeskLib) and Node tests (module.exports).
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GitDeskLib = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  // ---------- status, events and triggers ----------
  function statusInfo(item) {
    var status = item && item.status ? String(item.status) : '';
    var conclusion = item && item.conclusion ? String(item.conclusion) : '';
    if (status === 'in_progress') return { label: 'In progress', kind: 'run', tone: 'run', icon: 'loader', spin: true };
    if (status === 'queued' || status === 'waiting' || status === 'pending' || status === 'requested') return { label: 'Queued', kind: 'neutral', tone: 'neutral', icon: 'clock', spin: false };
    if (conclusion === 'success') return { label: 'Passed', kind: 'ok', tone: 'ok', icon: 'checkCircle', spin: false };
    if (conclusion === 'failure') return { label: 'Failed', kind: 'bad', tone: 'bad', icon: 'xCircle', spin: false };
    if (conclusion === 'timed_out') return { label: 'Timed out', kind: 'bad', tone: 'bad', icon: 'xCircle', spin: false };
    if (conclusion === 'cancelled') return { label: 'Cancelled', kind: 'neutral', tone: 'neutral', icon: 'ban', spin: false };
    if (conclusion === 'skipped') return { label: 'Skipped', kind: 'neutral', tone: 'neutral', icon: 'clock', spin: false };
    if (conclusion === 'action_required') return { label: 'Action required', kind: 'amber', tone: 'amber', icon: 'alert', spin: false };
    if (status === 'completed') return { label: 'Completed', kind: 'neutral', tone: 'neutral', icon: 'checkCircle', spin: false };
    return { label: status ? status.replace(/_/g, ' ') : 'Unknown', kind: 'neutral', tone: 'neutral', icon: 'clock', spin: false };
  }

  function eventMeta(event) {
    if (event === 'workflow_dispatch') return { label: 'Manual', cls: 'manual' };
    if (event === 'schedule') return { label: 'Schedule', cls: 'schedule' };
    if (event === 'push') return { label: 'Push', cls: '' };
    if (event === 'pull_request') return { label: 'Pull request', cls: '' };
    var text = String(event || 'other').replace(/_/g, ' ');
    return { label: text.charAt(0).toUpperCase() + text.slice(1), cls: '' };
  }

  function triggerSource(triggers) {
    var t = triggers || {};
    var parts = [];
    if (t.push) parts.push('push');
    if (t.pullRequest) parts.push('pull request');
    if (!parts.length) return 'manual dispatch';
    return parts.join(' and ');
  }

  function triggerText(triggers) {
    var t = triggers || {};
    if (t.push || t.pullRequest) return 'Runs on ' + triggerSource(t);
    if (t.dispatch && t.dispatch.enabled) return 'Manual only';
    if (t.schedules && t.schedules.length) return 'On schedule';
    if (t.parsed === false) return "Triggers couldn't be read";
    return 'No triggers found';
  }

  // ---------- time formatting ----------
  function formatDuration(totalSeconds) {
    if (totalSeconds == null || !isFinite(totalSeconds)) return '';
    var s = Math.max(0, Math.round(Number(totalSeconds)));
    if (s < 60) return s + 's';
    var m = Math.floor(s / 60);
    var rem = s % 60;
    if (m < 60) return rem ? m + 'm ' + rem + 's' : m + 'm';
    var h = Math.floor(m / 60);
    var mm = m % 60;
    return mm ? h + 'h ' + mm + 'm' : h + 'h';
  }

  function formatRelative(iso, nowMs) {
    if (!iso) return '';
    var t = new Date(iso).getTime();
    if (!isFinite(t)) return '';
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    var diff = Math.max(0, Math.round((now - t) / 1000));
    if (diff < 45) return 'just now';
    var min = Math.floor(diff / 60);
    if (min < 1) return '1 min ago';
    if (min < 60) return min + ' min ago';
    var h = Math.floor(min / 60);
    var rem = min % 60;
    if (h < 24) return rem ? h + ' h ' + rem + ' min ago' : h + ' h ago';
    var d = Math.floor(h / 24);
    return d === 1 ? 'yesterday' : d + ' days ago';
  }

  function formatUpdated(elapsedSeconds) {
    var s = Math.max(0, Math.floor(elapsedSeconds || 0));
    if (s < 10) return 'just now';
    if (s < 60) return s + ' s ago';
    return Math.floor(s / 60) + ' min ago';
  }

  function formatUntil(target, nowMs) {
    var t = target instanceof Date ? target.getTime() : new Date(target).getTime();
    if (!isFinite(t)) return '';
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    var diff = Math.max(0, Math.round((t - now) / 1000));
    if (diff < 60) return 'in less than a minute';
    var min = Math.round(diff / 60);
    if (min < 60) return 'in ' + min + ' min';
    var h = Math.floor(min / 60);
    var rem = min % 60;
    if (h < 24) return rem ? 'in ' + h + ' h ' + rem + ' min' : 'in ' + h + ' h';
    var d = Math.floor(h / 24);
    var hh = h % 24;
    return hh ? 'in ' + d + ' d ' + hh + ' h' : 'in ' + d + ' d';
  }

  function formatNextExact(target, nowMs) {
    var date = target instanceof Date ? target : new Date(target);
    if (!isFinite(date.getTime())) return '';
    var now = new Date(typeof nowMs === 'number' ? nowMs : Date.now());
    var hm = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
    var sameDay = date.getDate() === now.getDate() && date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
    if (sameDay) return 'Today at ' + hm;
    var day = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).format(date);
    return day + ' at ' + hm;
  }

  function formatLocalTime(target, timeZone) {
    var date = target instanceof Date ? target : new Date(target);
    if (!isFinite(date.getTime())) return '';
    try {
      return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: timeZone || undefined, timeZoneName: 'short' }).format(date);
    } catch (error) {
      return '';
    }
  }

  // ---------- cron (standard 5-field subset, UTC) ----------
  function parseCronField(expr, min, max, mapDow) {
    var out = new Set();
    var parts = String(expr).split(',');
    for (var p = 0; p < parts.length; p++) {
      var match = parts[p].match(/^(\*|\d+(?:-\d+)?)(?:\/(\d+))?$/);
      if (!match) return null;
      var lo, hi;
      if (match[1] === '*') { lo = min; hi = max; }
      else if (match[1].indexOf('-') >= 0) { var pair = match[1].split('-'); lo = Number(pair[0]); hi = Number(pair[1]); }
      else { lo = hi = Number(match[1]); }
      var step = match[2] ? Number(match[2]) : 1;
      if (step < 1 || lo < min || hi > max || lo > hi) return null;
      for (var v = lo; v <= hi; v += step) out.add(mapDow && v === 7 ? 0 : v);
    }
    return out.size ? out : null;
  }

  function nextCron(expr, fromDate) {
    var fields = String(expr || '').trim().split(/\s+/);
    if (fields.length !== 5) return null;
    var mins = parseCronField(fields[0], 0, 59, false);
    var hours = parseCronField(fields[1], 0, 23, false);
    var doms = parseCronField(fields[2], 1, 31, false);
    var mons = parseCronField(fields[3], 1, 12, false);
    var dows = parseCronField(fields[4], 0, 7, true);
    if (!mins || !hours || !doms || !mons || !dows) return null;
    var d = new Date((fromDate instanceof Date ? fromDate : new Date()).getTime());
    d.setUTCSeconds(0, 0);
    d.setUTCMinutes(d.getUTCMinutes() + 1);
    for (var i = 0; i < 366 * 24 * 60; i++) {
      if (mins.has(d.getUTCMinutes()) && hours.has(d.getUTCHours()) && doms.has(d.getUTCDate()) && mons.has(d.getUTCMonth() + 1) && dows.has(d.getUTCDay())) {
        return new Date(d.getTime());
      }
      d.setUTCMinutes(d.getUTCMinutes() + 1);
    }
    return null;
  }

  function humanCron(expr) {
    var fields = String(expr || '').trim().split(/\s+/);
    if (fields.length !== 5) return 'Cron ' + expr + ' (UTC)';
    var min = fields[0], hour = fields[1], dom = fields[2], mon = fields[3], dow = fields[4];
    if (/^\d+$/.test(min) && /^\d+$/.test(hour) && dom === '*' && mon === '*' && dow === '*') {
      return 'Every day at ' + pad2(hour) + ':' + pad2(min) + ' UTC';
    }
    if (min === '0' && /^\*\/\d+$/.test(hour) && dom === '*' && mon === '*' && dow === '*') {
      return 'Every ' + hour.slice(2) + ' hours, on the hour (UTC)';
    }
    return 'Cron ' + expr + ' (UTC)';
  }

  // ---------- minimal GitHub workflow YAML reader (on: section only) ----------
  function stripComment(raw) {
    var text = String(raw == null ? '' : raw);
    var quote = null;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (quote) {
        if (quote === '"' && ch === '\\') { i++; continue; }
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"' || ch === "'") { quote = ch; continue; }
      if (ch === '#' && (i === 0 || /\s/.test(text[i - 1]))) return text.slice(0, i).trimEnd();
    }
    return text;
  }

  function parseScalar(raw) {
    var text = stripComment(raw).trim();
    if (!text) return '';
    if (text[0] === '"' || text[0] === "'") {
      var quote = text[0];
      var out = '';
      for (var i = 1; i < text.length; i++) {
        var ch = text[i];
        if (quote === '"' && ch === '\\' && i + 1 < text.length) {
          var next = text[++i];
          out += next === 'n' ? '\n' : next === 't' ? '\t' : next;
          continue;
        }
        if (ch === quote) {
          if (quote === "'" && text[i + 1] === "'") { out += "'"; i++; continue; }
          return out;
        }
        out += ch;
      }
      return out;
    }
    return text;
  }

  function splitTopLevel(text, sep) {
    var parts = [];
    var current = '';
    var quote = null;
    var depth = 0;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (quote) {
        current += ch;
        if (quote === '"' && ch === '\\' && i + 1 < text.length) { current += text[++i]; continue; }
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"' || ch === "'") { quote = ch; current += ch; continue; }
      if (ch === '[' || ch === '{') { depth++; current += ch; continue; }
      if (ch === ']' || ch === '}') { depth = Math.max(0, depth - 1); current += ch; continue; }
      if (ch === sep && depth === 0) { parts.push(current); current = ''; continue; }
      current += ch;
    }
    parts.push(current);
    return parts;
  }

  function parseFlowList(text) {
    var inner = String(text || '').trim();
    if (inner.charAt(0) === '[') inner = inner.slice(1);
    if (inner.charAt(inner.length - 1) === ']') inner = inner.slice(0, -1);
    return splitTopLevel(inner, ',').map(parseScalar).filter(function (item) { return item !== ''; });
  }

  function emptyTriggers() {
    return { parsed: false, events: [], schedules: [], dispatch: { enabled: false, inputs: [] }, push: false, pullRequest: false };
  }

  function normalizeInputDef(entry) {
    var props = {};
    var options = [];
    var optionsIndent = null;
    (entry.props || []).forEach(function (prop) {
      var text = prop.text;
      var indent = prop.indent;
      if (optionsIndent !== null && indent > optionsIndent) {
        var item = text.match(/^-\s*(.+)$/);
        if (item) {
          var opt = parseScalar(item[1]);
          if (opt !== '') options.push(opt);
        }
        return;
      }
      optionsIndent = null;
      var m = text.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
      if (!m) return;
      var key = m[1];
      var raw = m[2].trim();
      if (key === 'options' && !raw) { optionsIndent = indent; options = []; return; }
      if (key === 'options' && raw.charAt(0) === '[') { options = parseFlowList(raw); return; }
      props[key] = parseScalar(raw);
    });
    var type = props.type ? String(props.type) : (options.length ? 'choice' : 'string');
    if (['string', 'choice', 'boolean', 'environment'].indexOf(type) < 0) type = 'string';
    var def = props.default != null ? String(props.default) : '';
    if (type === 'boolean') def = !def ? 'false' : (/^(true|1|yes)$/i.test(def) ? 'true' : 'false');
    if (type === 'choice') {
      if (!options.length && def) options = [def];
      if (def === '' && options.length) def = options[0];
      if (options.length && options.indexOf(def) < 0) def = options[0];
    }
    var input = {
      name: entry.name,
      description: props.description ? String(props.description) : '',
      required: /^(true|yes|1)$/i.test(String(props.required || '')),
      type: type,
      default: def,
    };
    if (type === 'choice' || options.length) input.options = options;
    return input;
  }

  function parseDispatchInputs(block) {
    var out = [];
    var children = block.children || [];
    var inputsIndex = -1;
    var inputsIndent = 0;
    for (var i = 0; i < children.length; i++) {
      var c = children[i];
      var cleaned = stripComment(c.text).trim();
      var m = cleaned.match(/^inputs:\s*(.*)$/);
      if (m) { inputsIndex = i; inputsIndent = c.indent; break; }
    }
    if (inputsIndex < 0) return out;
    var childIndent = null;
    for (var j = inputsIndex + 1; j < children.length; j++) {
      var child = children[j];
      if (child.indent <= inputsIndent) break;
      if (childIndent === null || child.indent < childIndent) childIndent = child.indent;
    }
    if (childIndent === null) return out;
    var current = null;
    for (var k = inputsIndex + 1; k < children.length; k++) {
      var line = children[k];
      if (line.indent <= inputsIndent) break;
      var text = stripComment(line.text).trim();
      if (!text) continue;
      if (line.indent === childIndent) {
        var keyMatch = text.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
        if (keyMatch) {
          current = { name: keyMatch[1], props: [] };
          out.push(current);
        }
        continue;
      }
      if (line.indent > childIndent && current) {
        current.props.push({ indent: line.indent, text: text });
      }
    }
    return out.map(normalizeInputDef);
  }

  function parseWorkflowSource(source) {
    var triggers = emptyTriggers();
    if (typeof source !== 'string' || !source.trim()) return triggers;
    var lines = source.replace(/\r\n?/g, '\n').split('\n');
    var onIndex = -1;
    var onValue = '';
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (!line.trim() || /^\s/.test(line) || /^\s*#/.test(line)) continue;
      var cleaned = stripComment(line);
      var match = cleaned.match(/^(?:"on"|'on'|on):\s*(.*)$/);
      if (match) { onIndex = i; onValue = match[1].trim(); break; }
    }
    if (onIndex < 0) return triggers;
    triggers.parsed = true;
    var events = [];
    var blocks = [];
    if (onValue) {
      var value = stripComment(onValue).trim();
      if (value.charAt(0) === '[') {
        events = parseFlowList(value);
      } else if (value) {
        events = [parseScalar(value)];
      }
    } else {
      var end = lines.length;
      for (var j = onIndex + 1; j < lines.length; j++) {
        var rawLine = lines[j];
        if (!rawLine.trim() || /^\s*#/.test(rawLine)) continue;
        if (!/^\s/.test(rawLine)) { end = j; break; }
      }
      var meaningful = [];
      for (var k = onIndex + 1; k < end; k++) {
        if (lines[k].trim() && !/^\s*#/.test(lines[k])) meaningful.push(lines[k]);
      }
      if (!meaningful.length) return triggers;
      var baseIndent = meaningful[0].match(/^\s*/)[0].length;
      var current = null;
      for (var m = 0; m < meaningful.length; m++) {
        var entryText = meaningful[m];
        var indent = entryText.match(/^\s*/)[0].length;
        var trimmed = stripComment(entryText).trim();
        if (!trimmed) continue;
        if (indent === baseIndent) {
          current = null;
          var listMatch = trimmed.match(/^-\s*([A-Za-z_][\w-]*)\s*:?.*$/);
          if (listMatch && !/^-\s+[A-Za-z_][\w-]*\s*:\s*\S/.test(trimmed)) {
            events.push(listMatch[1]);
            continue;
          }
          var blockMatch = trimmed.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
          if (blockMatch) {
            current = { name: blockMatch[1], inline: blockMatch[2].trim(), indent: indent, children: [] };
            blocks.push(current);
            if (events.indexOf(current.name) < 0) events.push(current.name);
            continue;
          }
        }
        if (current && indent > current.indent) {
          current.children.push({ text: entryText, indent: indent });
        }
      }
    }
    triggers.events = events;
    triggers.push = events.indexOf('push') >= 0;
    triggers.pullRequest = events.indexOf('pull_request') >= 0;
    blocks.forEach(function (block) {
      if (block.name === 'schedule') {
        block.children.forEach(function (child) {
          var t = child.text.trim();
          var m = t.match(/^-\s*cron:\s*(.+)$/) || t.match(/^cron:\s*(.+)$/);
          if (m) {
            var cron = parseScalar(m[1]).trim();
            if (cron) triggers.schedules.push(cron);
          }
        });
      }
      if (block.name === 'workflow_dispatch') {
        triggers.dispatch.enabled = true;
        triggers.dispatch.inputs = parseDispatchInputs(block);
      }
    });
    if (events.indexOf('workflow_dispatch') >= 0 && !triggers.dispatch.enabled) {
      triggers.dispatch.enabled = true;
    }
    return triggers;
  }

  // ---------- dispatch helpers ----------
  function defaultInputValues(inputs) {
    var out = {};
    (inputs || []).forEach(function (input) {
      if (input.default != null) out[input.name] = String(input.default);
      else if (input.type === 'choice' && input.options && input.options.length) out[input.name] = input.options[0];
      else if (input.type === 'boolean') out[input.name] = 'false';
      else out[input.name] = '';
    });
    return out;
  }

  function quoteArg(value) {
    var text = String(value);
    if (/^[A-Za-z0-9._\/:-]+$/.test(text)) return text;
    return "'" + text.replace(/'/g, "'\\''") + "'";
  }

  function dispatchCommand(options) {
    var opts = options || {};
    var inputs = opts.inputs || [];
    var values = opts.values || {};
    var command = 'gh workflow run ' + opts.file + ' --ref ' + (opts.ref || '<ref>') + ' -R ' + opts.repo;
    var pairs = [];
    inputs.forEach(function (input) {
      var value = values[input.name] != null ? String(values[input.name]) : '';
      if (value === '') return;
      if (value === String(input.default == null ? '' : input.default)) return;
      pairs.push('-f ' + input.name + '=' + quoteArg(value));
    });
    if (!pairs.length) return command;
    return command + ' \\\n  ' + pairs.join(' \\\n  ');
  }

  function validateDispatch(inputs, ref, values) {
    var branch = String(ref == null ? '' : ref).trim();
    if (!/^[A-Za-z0-9._\/-]{1,100}$/.test(branch) || branch.charAt(0) === '-' || branch.indexOf('..') >= 0) {
      return 'Enter a branch or tag name without spaces (for example main).';
    }
    var list = inputs || [];
    for (var i = 0; i < list.length; i++) {
      var input = list[i];
      var value = values && values[input.name] != null ? String(values[input.name]) : '';
      if (input.required && !value.trim()) return "'" + input.name + "' is required.";
      if (value.length > 1024) return "'" + input.name + "' is too long.";
      if (input.type === 'choice' && value && input.options && input.options.indexOf(value) < 0) return "'" + input.name + "' must be one of the listed options.";
      if (input.type === 'boolean' && value !== 'true' && value !== 'false') return "'" + input.name + "' must be true or false.";
    }
    return null;
  }

  // ---------- Agent context ----------
  function contextLabel(run) {
    var name = run && run.workflowName ? run.workflowName : 'Workflow';
    var num = run && run.runNumber ? ' #' + run.runNumber : '';
    return ('GitHub run · ' + name + num).slice(0, 80);
  }

  function buildRunContext(run, logText, maxChars) {
    var limit = maxChars || 5500;
    var header = [];
    header.push('Workflow: ' + (run.workflowName || 'Workflow'));
    header.push('Run: #' + (run.runNumber || '?') + ' — ' + (run.title || ''));
    header.push('Event: ' + eventMeta(run.event).label + ' · Branch: ' + (run.branch || '?') + (run.sha ? ' · ' + String(run.sha).slice(0, 7) : ''));
    header.push('Status: ' + statusInfo({ status: run.status, conclusion: run.conclusion }).label);
    var failedJob = null;
    var failedStep = null;
    (run.jobs || []).forEach(function (job) {
      (job.steps || []).forEach(function (step) {
        if (!failedStep && (step.conclusion === 'failure' || step.conclusion === 'timed_out')) { failedJob = job; failedStep = step; }
      });
      if (!failedJob && job && job.conclusion === 'failure') failedJob = job;
    });
    if (failedJob) header.push('Failed job: ' + failedJob.name);
    if (failedStep) header.push('Failed step: ' + failedStep.name);
    var head = header.join('\n');
    var log = logText ? String(logText).replace(/\r\n?/g, '\n').trim() : '';
    if (!log) return head.slice(0, limit);
    var logLines = log.split('\n').slice(-120);
    var label = '\n\nLog excerpt (last ' + logLines.length + ' lines):\n';
    var budget = limit - head.length - label.length;
    if (budget < 40) return head.slice(0, limit);
    var body = logLines.join('\n');
    if (body.length > budget) body = body.slice(body.length - budget);
    return head + label + body;
  }

  // ---------- GitDesk context excerpts ----------
  function buildPullContext(pull) {
    if (!pull || typeof pull !== 'object') return '';
    var lines = [];
    lines.push('Pull request #' + pull.number + ': ' + String(pull.title || ''));
    lines.push('State: ' + String(pull.state || '') + (pull.isDraft ? ' (draft)' : '') + (pull.autoQueue ? ' · Auto queue train' : ''));
    lines.push('Author: ' + String(pull.author || 'unknown'));
    lines.push('Branch: ' + String(pull.headRefName || '') + ' -> ' + String(pull.baseRefName || ''));
    if (pull.mergeable) lines.push('Mergeable: ' + String(pull.mergeable));
    if (pull.reviewDecision) lines.push('Review: ' + String(pull.reviewDecision));
    if (pull.url) lines.push('URL: ' + String(pull.url));
    if (Array.isArray(pull.labels) && pull.labels.length) lines.push('Labels: ' + pull.labels.join(', '));
    if (typeof pull.additions === 'number') lines.push('Changes: ' + pull.changedFiles + ' files, +' + pull.additions + ' -' + pull.deletions + ', ' + pull.commitsCount + ' commits, ' + pull.commentsCount + ' comments');
    if (Array.isArray(pull.checks) && pull.checks.length) {
      lines.push('Checks:');
      pull.checks.slice(0, 20).forEach(function (check) {
        lines.push('- ' + String(check.name || 'check') + ': ' + String(check.status || '') + (check.conclusion ? ' / ' + check.conclusion : ''));
      });
    }
    var body = String(pull.body || '').trim();
    if (body) {
      lines.push('Description:');
      lines.push(body.length > 1800 ? body.slice(0, 1799) + '…' : body);
    }
    return lines.join('\n').slice(0, 5500);
  }

  function buildIssueContext(issue) {
    if (!issue || typeof issue !== 'object') return '';
    var lines = [];
    lines.push('Issue #' + issue.number + ': ' + String(issue.title || ''));
    lines.push('State: ' + String(issue.state || ''));
    lines.push('Author: ' + String(issue.author || 'unknown'));
    if (issue.url) lines.push('URL: ' + String(issue.url));
    if (Array.isArray(issue.labels) && issue.labels.length) lines.push('Labels: ' + issue.labels.join(', '));
    lines.push('Comments: ' + String(issue.commentsCount == null ? 0 : issue.commentsCount));
    var body = String(issue.body || '').trim();
    if (body) {
      lines.push('Description:');
      lines.push(body.length > 2200 ? body.slice(0, 2199) + '…' : body);
    }
    return lines.join('\n').slice(0, 5500);
  }

  // ---------- stored UI preferences ----------
  function normalizePrefs(raw) {
    var prefs = { version: 1, view: 'overview', workflowFilter: 'all', statusFilter: 'all' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return prefs;
    if (['overview', 'pulls', 'issues', 'branches', 'runs', 'schedules'].indexOf(raw.view) >= 0) prefs.view = raw.view;
    var filters = ['all', 'in_progress', 'failed', 'passed'];
    if (typeof raw.statusFilter === 'string' && filters.indexOf(raw.statusFilter) >= 0) prefs.statusFilter = raw.statusFilter;
    if (raw.workflowFilter === 'all') prefs.workflowFilter = 'all';
    else if (typeof raw.workflowFilter === 'string' && raw.workflowFilter.length <= 120 && /^[A-Za-z0-9][A-Za-z0-9._-]*\.(yml|yaml)$/.test(raw.workflowFilter)) prefs.workflowFilter = raw.workflowFilter;
    return prefs;
  }

  return {
    escapeHtml: escapeHtml,
    pad2: pad2,
    statusInfo: statusInfo,
    eventMeta: eventMeta,
    triggerSource: triggerSource,
    triggerText: triggerText,
    formatDuration: formatDuration,
    formatRelative: formatRelative,
    formatUpdated: formatUpdated,
    formatUntil: formatUntil,
    formatNextExact: formatNextExact,
    formatLocalTime: formatLocalTime,
    parseCronField: parseCronField,
    nextCron: nextCron,
    humanCron: humanCron,
    parseScalar: parseScalar,
    parseWorkflowSource: parseWorkflowSource,
    defaultInputValues: defaultInputValues,
    quoteArg: quoteArg,
    dispatchCommand: dispatchCommand,
    validateDispatch: validateDispatch,
    contextLabel: contextLabel,
    buildRunContext: buildRunContext,
    buildPullContext: buildPullContext,
    buildIssueContext: buildIssueContext,
    normalizePrefs: normalizePrefs,
  };
});