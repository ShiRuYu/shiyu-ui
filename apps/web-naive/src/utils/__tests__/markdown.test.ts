import { describe, expect, it } from 'vitest';

import { renderSafeMarkdown } from '../markdown';

describe('renderSafeMarkdown', () => {
  it('renders chat formatting and escapes model-provided html', () => {
    const result = renderSafeMarkdown(
      '**answer**\n```ts\nconst ok = true;\n```\n<script>alert(1)</script>',
    );

    expect(result).toContain('<strong>answer</strong>');
    expect(result).toContain('<pre><code class="language-ts">');
    expect(result).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(result).not.toContain('<script>');
  });

  it('renders inline and display latex as mathml instead of raw source', () => {
    const result = renderSafeMarkdown(
      '设 \\(x^2+2x+1=0\\)，则\\[x=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}\\]',
    );

    expect(result).toContain('<math>');
    expect(result).toContain('<math display="block">');
    expect(result).toContain('<msup><mi>x</mi><mn>2</mn></msup>');
    expect(result).toContain('<mfrac>');
    expect(result).toContain('<msqrt>');
    expect(result).toContain('±');
    expect(result).not.toContain('\\(');
    expect(result).not.toContain('\\frac');
  });

  it('renders dollar latex, subscripts and greek letters', () => {
    const result = renderSafeMarkdown(
      '$a_1+\\alpha_i^2$ 与 $$\\sum_{i=1}^{n} i$$',
    );

    expect(result).toContain('<msub><mi>a</mi><mn>1</mn></msub>');
    expect(result).toContain('<msubsup>');
    expect(result).toContain('α');
    expect(result).toContain('∑');
    expect(result).not.toContain('$');
  });

  it('renders bare align* environments with rows, alignment and quad', () => {
    const result = renderSafeMarkdown(
      '推导：\\begin{align*} x &= a + b \\\\ &= c \\quad (1) \\end{align*} 完成',
    );

    expect(result).toContain('<math display="block">');
    expect(result).toContain('<mtable columnalign="right left"');
    expect(result.match(/<mtr>/g)).toHaveLength(2);
    expect(result).toContain('<mtd><mi>x</mi></mtd>');
    expect(result).toContain('<mspace width="1em"></mspace>');
    expect(result).not.toContain('beginalign');
    expect(result).not.toContain('\\begin');
    expect(result).not.toContain('\\quad');
    expect(result).not.toContain('\\\\');
    expect(result).not.toContain('&=');
  });

  it('renders aligned and cases environments inside display math', () => {
    const aligned = renderSafeMarkdown(
      '$$\\begin{aligned} f(x) &= x^2 \\\\ g(x) &= 2x \\end{aligned}$$',
    );
    const cases = renderSafeMarkdown(
      '\\[y=\\begin{cases} x, & x \\ge 0 \\\\[6pt] -x, & x < 0 \\end{cases}\\]',
    );

    expect(aligned).toContain('<mtable columnalign="right left"');
    expect(aligned.match(/<mtr>/g)).toHaveLength(2);
    expect(aligned).not.toContain('aligned');
    expect(cases).toContain('<mo fence="true" stretchy="true">{</mo>');
    expect(cases).toContain('<mtable columnalign="left left"');
    expect(cases.match(/<mtr>/g)).toHaveLength(2);
    expect(cases).toContain('<mo>&lt;</mo>');
    expect(cases).not.toContain('cases');
    expect(cases).not.toContain('[6pt]');
  });

  it('keeps nested cases rows separate from the outer align rows', () => {
    const result = renderSafeMarkdown(
      '\\begin{align} a &= \\begin{cases} 1, & x > 0 \\\\ 2, & x < 0 \\end{cases} \\\\ b &= a \\& c \\end{align}',
    );

    // 外层 2 行 + cases 内层 2 行
    expect(result.match(/<mtr>/g)).toHaveLength(4);
    expect(result).toContain('<mo>&amp;</mo>');
    expect(result).not.toContain('begin');
    expect(result).not.toContain('cases');
  });

  it('renders qquad and line breaks inside and outside math', () => {
    const result = renderSafeMarkdown(
      '\\(a \\qquad b \\\\ c\\)，甲\\quad乙\\\\丙',
    );

    expect(result).toContain('<mspace width="2em"></mspace>');
    expect(result).toContain('<mspace linebreak="newline"></mspace>');
    expect(result).toContain('甲\u2003乙<br>丙');
    expect(result).not.toContain('\\qquad');
    expect(result).not.toContain('\\quad');
  });

  it('does not treat prices or code as formulas and escapes math html', () => {
    const result = renderSafeMarkdown(
      '价格 $5 和 $10，代码 `\\(x\\)`，公式 \\(a<b\\)',
    );

    expect(result).toContain('$5');
    expect(result).toContain('<code>\\(x\\)</code>');
    expect(result).toContain('<mo>&lt;</mo>');
    expect(result).not.toContain('<b>');
  });
});
