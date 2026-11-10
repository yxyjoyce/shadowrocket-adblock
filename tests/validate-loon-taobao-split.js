'use strict';

var assert = require('assert');
var cp = require('child_process');
var fs = require('fs');
var path = require('path');

var root = path.join(__dirname, '..');
var baseline = cp.execFileSync('git', ['show', '54691ea:loon-adblock.plugin'], { cwd: root, encoding: 'utf8' });
var currentPath = path.join(root, 'loon-adblock.plugin');
var splitNames = [
  'loon-taobao-amdc.plugin',
  'loon-taobao-ad-domains.plugin',
  'loon-taobao-ad-api-material.plugin',
  'loon-taobao-home-response.plugin'
];
var current = fs.readFileSync(currentPath, 'utf8');
var splits = splitNames.map(function (name) {
  return { name: name, text: fs.readFileSync(path.join(root, name), 'utf8') };
});

function sectionText(text, name) {
  var lines = text.replace(/\r/g, '').split('\n');
  var start = lines.indexOf('[' + name + ']');
  var end = lines.length;
  var i;
  if (start < 0) {
    return [];
  }
  for (i = start + 1; i < lines.length; i += 1) {
    if (/^\[[^\]]+\]$/.test(lines[i])) {
      end = i;
      break;
    }
  }
  return lines.slice(start + 1, end);
}

function active(text, name) {
  return sectionText(text, name).filter(function (line) {
    var value = line.trim();
    return value !== '' && value.charAt(0) !== '#';
  });
}

function multisetSubtract(lines, removed) {
  var remaining = lines.slice();
  removed.forEach(function (line) {
    var index = remaining.indexOf(line);
    assert.notStrictEqual(index, -1, 'moved line missing from fixed baseline: ' + line);
    remaining.splice(index, 1);
  });
  return remaining;
}

function orderedSubset(lines, selected) {
  var counts = {};
  selected.forEach(function (line) {
    counts[line] = (counts[line] || 0) + 1;
  });
  return lines.filter(function (line) {
    if (!counts[line]) {
      return false;
    }
    counts[line] -= 1;
    return true;
  });
}

function sorted(lines) {
  return lines.slice().sort();
}

function allSplitLines(name) {
  return splits.reduce(function (lines, item) {
    return lines.concat(active(item.text, name));
  }, []);
}

function assertContains(text, marker, message) {
  assert.notStrictEqual(text.indexOf(marker), -1, message || marker);
}

['Rule', 'Rewrite', 'Script'].forEach(function (section) {
  var baselineLines = active(baseline, section);
  var movedLines = allSplitLines(section);
  var currentLines = active(current, section);
  var migratedLines = currentLines.concat(movedLines);
  assert.deepStrictEqual(sorted(migratedLines), sorted(baselineLines), section + ' migration completeness');
  assert.deepStrictEqual(currentLines, multisetSubtract(baselineLines, movedLines), section + ' non-target order preservation');
  splits.forEach(function (item) {
    var splitLines = active(item.text, section);
    assert.deepStrictEqual(splitLines, orderedSubset(baselineLines, splitLines), item.name + ' ' + section + ' source order');
  });
});

var baselineMitm = active(baseline, 'Mitm').join('\n');
var migratedMitm = active(current, 'Mitm').concat(allSplitLines('Mitm')).join('\n');
function hosts(text) {
  var result = new Set();
  text.split('\n').forEach(function (line) {
    if (/^hostname\s*=/.test(line)) {
      line.replace(/^hostname\s*=\s*/, '').split(',').forEach(function (host) {
        host = host.trim();
        if (host) {
          result.add(host);
        }
      });
    }
  });
  return Array.from(result).sort();
}
assert.deepStrictEqual(hosts(migratedMitm), hosts(baselineMitm), 'MITM dependency preservation');

assert.strictEqual(active(splits[0].text, 'Script').length, 2, 'amdc has two scripts');
assertContains(splits[0].text, '/amdc/mobileDispatch', 'wide amdc script migrated');
assertContains(splits[0].text, 'amdc\\.m\\.taobao\\.com', 'Taobao amdc script migrated');
assertContains(splits[0].text, '影响其他 App', 'amdc cross-app warning');
assert.strictEqual(active(splits[1].text, 'Rule').length, 25, 'ad domain count');
assert.strictEqual(active(splits[2].text, 'Rewrite').length, 9, 'ad api/material count');
assertContains(splits[2].text, 'mtop\\.etao\\.noah\\.query', 'etao splash rules migrated');
assertContains(splits[2].text, 'mtop\\.o2o\\.ad\\.gateway\\.get', 'o2o ad rule migrated');
assert.strictEqual(active(splits[3].text, 'Rewrite').length, 2, 'home rewrite count');
assert.strictEqual(active(splits[3].text, 'Script').length, 1, 'home response script count');
assertContains(splits[3].text, '与广告域名插件同时启用时以拦截为先', 'ordering note');

[
  'freshippo',
  'cainiao',
  'goofish',
  'fliggy',
  'damai',
  'film',
  'aicloud'
].forEach(function (marker) {
  assert(new RegExp(marker).test(current), 'non-target rule remains in original: ' + marker);
});

console.log('Taobao split validation passed: Rule=%d Rewrite=%d Script=%d', allSplitLines('Rule').length, allSplitLines('Rewrite').length, allSplitLines('Script').length);
