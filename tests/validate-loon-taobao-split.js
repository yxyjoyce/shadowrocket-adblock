'use strict';

var assert = require('assert');
var cp = require('child_process');
var fs = require('fs');
var path = require('path');

var root = path.join(__dirname, '..');
var baseline = cp.execFileSync('git', ['show', '54691ea:loon-adblock.plugin'], { cwd: root, encoding: 'utf8' });
var current = fs.readFileSync(path.join(root, 'loon-adblock.plugin'), 'utf8');
var amdc = fs.readFileSync(path.join(root, 'loon-taobao-amdc.plugin'), 'utf8');
var removedPlugins = [
  'loon-taobao-ad-domains.plugin',
  'loon-taobao-ad-api-material.plugin',
  'loon-taobao-home-response.plugin'
];

function lines(text) {
  return text.replace(/\r/g, '').split('\n');
}

function sectionText(text, name) {
  var source = lines(text);
  var start = source.indexOf('[' + name + ']');
  var end = source.length;
  var i;
  if (start < 0) {
    return [];
  }
  for (i = start + 1; i < source.length; i += 1) {
    if (/^\[[^\]]+\]$/.test(source[i])) {
      end = i;
      break;
    }
  }
  return source.slice(start + 1, end);
}

function activeSection(text, name) {
  return sectionText(text, name).filter(function (line) {
    var value = line.trim();
    return value !== '' && value.charAt(0) !== '#';
  });
}

var baselineLines = lines(baseline);
var amdcScripts = activeSection(baseline, 'Script').filter(function (line) {
  return line.indexOf('amdc.js') >= 0 && line.indexOf('tag="amdc"') >= 0;
});
assert.strictEqual(amdcScripts.length, 2, 'fixed baseline must contain exactly two amdc scripts');

var expectedMain = baselineLines.filter(function (line) {
  return amdcScripts.indexOf(line) === -1;
});
assert.deepStrictEqual(lines(current), expectedMain, 'main plugin must equal 54691ea except the two amdc scripts');
assert.deepStrictEqual(activeSection(amdc, 'Script'), amdcScripts, 'independent amdc scripts must equal the fixed baseline');
assert.strictEqual(activeSection(current, 'Script').some(function (line) {
  return amdcScripts.indexOf(line) >= 0;
}), false, 'amdc scripts must not return to the main plugin');

removedPlugins.forEach(function (name) {
  assert.strictEqual(fs.existsSync(path.join(root, name)), false, name + ' must be deleted');
});

console.log('Taobao merge-back validation passed: main differs from 54691ea only by %d amdc scripts', amdcScripts.length);
