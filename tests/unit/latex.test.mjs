// Unit - engines.latex: LaTeX arrows, Greek letters and operators inside $...$ (and \(...\))
// are drawn as real characters; anything not on the list is left exactly as written; code is
// never touched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import engines from '../../src/js/engines.js';

const latex = engines.latex;
const BT = String.fromCharCode(96);
const fence = (lang, body) => BT + BT + BT + lang + '\n' + body + '\n' + BT + BT + BT;

test('arrows, Greek letters and operators become real characters', () => {
  assert.equal(latex('Primacy $\\rightarrow$ Middle $\\to$ End'), 'Primacy \u2192 Middle \u2192 End');
  assert.equal(latex('$\\alpha \\le \\beta \\Rightarrow \\gamma$'), '\u03B1 \u2264 \u03B2 \u21D2 \u03B3');
  assert.equal(latex('$x \\leftarrow x + 1$'), 'x \u2190 x + 1');
  assert.equal(latex('cost: $\\pm 5\\%$'), 'cost: \u00B1 5%');
  assert.equal(latex('$a \\leftrightarrow b \\iff c \\approx d$'), 'a \u2194 b \u21D4 c \u2248 d');
});

test('scripts, accents, text and roots', () => {
  assert.equal(latex('$x^{2} \\times y_{10}$'), 'x\u00B2 \u00D7 y\u2081\u2080');
  assert.equal(latex('$\\text{speed} \\ge v_{max}$'), 'speed \u2265 v\u2098\u2090\u2093');
  assert.equal(latex('$\\sqrt{x}$'), '\u221A(x)');
  assert.equal(latex('$\\hat{x} + \\bar{y}$'), 'x\u0302 + y\u0304');
  assert.equal(latex('$\\Gamma \\to \\Omega\\dots$'), '\u0393 \u2192 \u03A9\u2026');
});

test('a span holding anything unknown is left exactly as written', () => {
  for (const s of ['$\\frac{1}{2}$', '$\\unknown{3}$', '$x^{*}$', '$q_{z}$', '$5 and $10', '$x$ is $y$', '$ \\rightarrow$', '$E = mc^2$']) {
    assert.equal(latex(s), s, s);
  }
  assert.equal(latex('$$x \\to y$$'), '$$x \\to y$$');
  assert.equal(latex(undefined), '');
  assert.equal(latex(null), '');
  assert.equal(latex(42), '42');
});

test('code is never touched', () => {
  assert.equal(latex('a ' + BT + '\\to' + BT + ' b'), 'a ' + BT + '\\to' + BT + ' b');
  assert.equal(latex(fence('latex', '$\\to$') + '\nafter $\\to$'), fence('latex', '$\\to$') + '\nafter \u2192');
  assert.equal(latex('~~~\n$\\to$\n~~~'), '~~~\n$\\to$\n~~~');
  assert.equal(latex(fence('', '$\\to$') + '\n' + fence('', '$\\to$')), fence('', '$\\to$') + '\n' + fence('', '$\\to$'));
  assert.equal(latex('run ' + BT + ' \\alpha ' + BT + ' then $\\beta$'), 'run ' + BT + ' \\alpha ' + BT + ' then \u03B2');
});

test('the bracket form, and bold headings as models write them', () => {
  assert.equal(latex('\\(x \\mapsto y\\)'), 'x \u21A6 y');
  assert.equal(latex('**Primacy $\\rightarrow$ Middle $\\rightarrow$ Terminal Slot Physics:**'), '**Primacy \u2192 Middle \u2192 Terminal Slot Physics:**');
  assert.equal(latex('line one $\\to$\nline two $\\leftarrow$'), 'line one \u2192\nline two \u2190');
});
