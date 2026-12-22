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
    const result = renderSafeMarkdown('$a_1+\\alpha_i^2$ 与 $$\\sum_{i=1}^{n} i$$');

    expect(result).toContain('<msub><mi>a</mi><mn>1</mn></msub>');
    expect(result).toContain('<msubsup>');
    expect(result).toContain('α');
    expect(result).toContain('∑');
    expect(result).not.toContain('$');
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
