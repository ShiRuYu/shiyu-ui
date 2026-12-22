function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function renderInline(value: string): string {
  return value
    .replaceAll(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replaceAll(/\*([^*]+)\*/g, '<em>$1</em>');
}

/** LaTeX 命令到 Unicode 符号（MathML 中以 <mo>/<mi> 呈现）。 */
const LATEX_SYMBOLS: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε',
  zeta: 'ζ', eta: 'η', theta: 'θ', iota: 'ι', kappa: 'κ',
  lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ',
  sigma: 'σ', tau: 'τ', phi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ',
  Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  times: '×', div: '÷', cdot: '·', pm: '±', mp: '∓',
  le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠',
  approx: '≈', equiv: '≡', sim: '∼', propto: '∝',
  infty: '∞', partial: '∂', nabla: '∇', emptyset: '∅',
  in: '∈', notin: '∉', subset: '⊂', supset: '⊃',
  subseteq: '⊆', supseteq: '⊇', cup: '∪', cap: '∩',
  rightarrow: '→', leftarrow: '←', Rightarrow: '⇒',
  Leftarrow: '⇐', leftrightarrow: '↔', Leftrightarrow: '⇔',
  angle: '∠', triangle: '△', perp: '⊥', parallel: '∥',
  circ: '∘', degree: '°', prime: '′',
  sum: '∑', prod: '∏', int: '∫', oint: '∮',
  forall: '∀', exists: '∃', neg: '¬', land: '∧', lor: '∨',
  ldots: '…', cdots: '⋯', dots: '…',
  langle: '⟨', rangle: '⟩', lfloor: '⌊', rfloor: '⌋',
  lceil: '⌈', rceil: '⌉',
};

const OPERATORS = new Set([...'+-=<>()[]|/!,:;']);

/**
 * Minimal LaTeX -> MathML converter for the formulas models emit in
 * explanations (\(x^2\), \[\frac{a}{b}\], $...$, $$...$$). Native MathML
 * needs no KaTeX/MathJax dependency or web fonts. All text nodes are
 * escaped, so formula content cannot inject HTML either.
 */
class LatexParser {
  private pos = 0;

  constructor(private readonly source: string) {}

  parse(): string {
    return this.parseSequence(false);
  }

  private parseAtom(): string {
    const char = this.peek();
    if (!char) return '<mrow></mrow>';
    if (char === '{') return this.parseGroup();
    if (char === '\\') return this.parseCommand();
    if (/\s/.test(char)) {
      this.pos += 1;
      return '';
    }
    if (/[0-9]/.test(char)) {
      const start = this.pos;
      while (/[0-9.]/.test(this.peek())) this.pos += 1;
      return `<mn>${escapeHtml(this.source.slice(start, this.pos))}</mn>`;
    }
    this.pos += 1;
    if (/[a-zA-Z]/.test(char)) return `<mi>${char}</mi>`;
    if (OPERATORS.has(char)) return `<mo>${escapeHtml(char)}</mo>`;
    return `<mo>${escapeHtml(char)}</mo>`;
  }

  private parseCommand(): string {
    this.pos += 1; // 跳过反斜杠
    const char = this.peek();
    if (!/[a-zA-Z]/.test(char)) {
      // \{ \} \% \$ \, \; \  等单字符命令
      this.pos += 1;
      if (char === ',' || char === ';' || char === ' ' || char === '!') {
        return '<mspace width="0.2em"></mspace>';
      }
      return `<mo>${escapeHtml(char)}</mo>`;
    }
    const start = this.pos;
    while (/[a-zA-Z]/.test(this.peek())) this.pos += 1;
    const command = this.source.slice(start, this.pos);

    switch (command) {
      case 'frac':
      case 'dfrac':
      case 'tfrac': {
        const numerator = this.parseAtom();
        const denominator = this.parseAtom();
        return `<mfrac>${numerator}${denominator}</mfrac>`;
      }
      case 'sqrt': {
        if (this.peek() === '[') {
          this.pos += 1;
          let depth = 1;
          const rootStart = this.pos;
          while (this.pos < this.source.length && depth > 0) {
            if (this.peek() === '[') depth += 1;
            if (this.peek() === ']') depth -= 1;
            if (depth > 0) this.pos += 1;
          }
          const root = new LatexParser(
            this.source.slice(rootStart, this.pos),
          ).parse();
          if (this.peek() === ']') this.pos += 1;
          return `<mroot>${this.parseAtom()}<mrow>${root}</mrow></mroot>`;
        }
        return `<msqrt>${this.parseAtom()}</msqrt>`;
      }
      case 'text':
      case 'textbf':
      case 'textit': {
        if (this.peek() === '{') {
          this.pos += 1;
          const textStart = this.pos;
          let depth = 1;
          while (this.pos < this.source.length && depth > 0) {
            if (this.peek() === '{') depth += 1;
            if (this.peek() === '}') depth -= 1;
            if (depth > 0) this.pos += 1;
          }
          const text = this.source.slice(textStart, this.pos);
          if (this.peek() === '}') this.pos += 1;
          return `<mtext>${escapeHtml(text)}</mtext>`;
        }
        return '';
      }
      case 'mathrm':
      case 'mathbf':
      case 'mathit':
      case 'mathbb':
      case 'mathcal':
      case 'boldsymbol': {
        return this.parseAtom();
      }
      case 'overline': {
        return `<mover>${this.parseAtom()}<mo>¯</mo></mover>`;
      }
      case 'underline': {
        return `<munder>${this.parseAtom()}<mo>_</mo></munder>`;
      }
      case 'hat': {
        return `<mover>${this.parseAtom()}<mo>^</mo></mover>`;
      }
      case 'vec': {
        return `<mover>${this.parseAtom()}<mo>→</mo></mover>`;
      }
      case 'left':
      case 'right':
      case 'big':
      case 'Big':
      case 'bigg':
      case 'Bigg':
      case 'displaystyle':
      case 'limits':
      case 'nolimits': {
        // 定界符本身由后续字符呈现；\left. 的 '.' 不显示
        if (this.peek() === '.') {
          this.pos += 1;
          return '';
        }
        return this.parseAtom();
      }
      default: {
        const symbol = LATEX_SYMBOLS[command];
        if (symbol) {
          const tag = /[α-ωΑ-Ω]/.test(symbol) ? 'mi' : 'mo';
          return `<${tag}>${symbol}</${tag}>`;
        }
        // 未知命令：按函数名呈现，如 \sin \cos \log \lim \max
        return `<mi>${escapeHtml(command)}</mi>`;
      }
    }
  }

  private parseGroup(): string {
    // 当前字符为 '{'
    this.pos += 1;
    const inner = this.parseSequence(true);
    if (this.peek() === '}') this.pos += 1;
    return `<mrow>${inner}</mrow>`;
  }

  private parseSequence(inGroup: boolean): string {
    const elements: string[] = [];
    while (this.pos < this.source.length) {
      const char = this.peek();
      if (char === '}') {
        if (inGroup) break;
        this.pos += 1;
        continue;
      }
      if (char === '^' || char === '_') {
        this.pos += 1;
        const script = this.parseAtom();
        const base = elements.pop() ?? '<mi></mi>';
        // x_i^2 / x^2_i 合并为 msubsup
        const combined = /^<m(sub|sup)>([\s\S]*)<\/m\1>$/.exec(base);
        if (combined) {
          const inner = combined[2] ?? '';
          const splitAt = inner.lastIndexOf('><');
          const basePart = inner.slice(0, splitAt + 1);
          const firstScript = inner.slice(splitAt + 1);
          elements.push(
            char === '^'
              ? `<msubsup>${basePart}${firstScript}${script}</msubsup>`
              : `<msubsup>${basePart}${script}${firstScript}</msubsup>`,
          );
        } else {
          elements.push(
            char === '^'
              ? `<msup>${base}${script}</msup>`
              : `<msub>${base}${script}</msub>`,
          );
        }
        continue;
      }
      const atom = this.parseAtom();
      if (atom) elements.push(atom);
    }
    return elements.join('');
  }

  private peek(): string {
    return this.source[this.pos] ?? '';
  }
}

function renderMath(latex: string, display: boolean): string {
  const inner = new LatexParser(latex.trim()).parse();
  const math = display
    ? `<math display="block"><mrow>${inner}</mrow></math>`
    : `<math><mrow>${inner}</mrow></math>`;
  return display
    ? `<span class="math-display" style="display:block;text-align:center;margin:0.5em 0">${math}</span>`
    : math;
}

/**
 * Render the small, safe Markdown subset used by streamed chat responses
 * and AI tutor explanations, including LaTeX formulas. Code and math are
 * extracted before escaping; everything else is escaped before any tags
 * are introduced, so model output cannot inject script or arbitrary HTML.
 */
function renderSafeMarkdown(markdown: string): string {
  const blocks: string[] = [];
  const stash = (html: string) => {
    const index = blocks.length;
    blocks.push(html);
    return `\u0000BLOCK${index}\u0000`;
  };

  let text = markdown.replaceAll(
    /```([\w-]*)\n?([\s\S]*?)```/g,
    (_match, language: string, code: string) => {
      const languageClass = language ? ` class="language-${language}"` : '';
      return stash(
        `<pre><code${languageClass}>${escapeHtml(code.trimEnd())}</code></pre>`,
      );
    },
  );
  // 行内代码先于公式抽取，避免 `\(x\)` 被当公式
  text = text.replaceAll(/`([^`\n]+)`/g, (_match, code: string) =>
    stash(`<code>${escapeHtml(code)}</code>`),
  );
  text = text.replaceAll(/\\\[([\s\S]*?)\\\]/g, (_match, latex: string) =>
    stash(renderMath(latex, true)),
  );
  text = text.replaceAll(/\$\$([\s\S]*?)\$\$/g, (_match, latex: string) =>
    stash(renderMath(latex, true)),
  );
  text = text.replaceAll(/\\\(([\s\S]*?)\\\)/g, (_match, latex: string) =>
    stash(renderMath(latex, false)),
  );
  // $...$ 行内公式：定界符内侧不能是空白，避免把金额 $5 和 $10 误判
  text = text.replaceAll(
    /\$(?!\s)([^$\n]*?)(?<!\s)\$/g,
    (_match, latex: string) => stash(renderMath(latex, false)),
  );

  let html = renderInline(escapeHtml(text)).replaceAll('\n', '<br>');
  blocks.forEach((block, index) => {
    html = html.replace(`\u0000BLOCK${index}\u0000`, block);
  });
  return html;
}

export { renderSafeMarkdown };
