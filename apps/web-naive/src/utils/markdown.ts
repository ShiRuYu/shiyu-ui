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
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'δ',
  epsilon: 'ε',
  zeta: 'ζ',
  eta: 'η',
  theta: 'θ',
  iota: 'ι',
  kappa: 'κ',
  lambda: 'λ',
  mu: 'μ',
  nu: 'ν',
  xi: 'ξ',
  pi: 'π',
  rho: 'ρ',
  sigma: 'σ',
  tau: 'τ',
  phi: 'φ',
  chi: 'χ',
  psi: 'ψ',
  omega: 'ω',
  Gamma: 'Γ',
  Delta: 'Δ',
  Theta: 'Θ',
  Lambda: 'Λ',
  Xi: 'Ξ',
  Pi: 'Π',
  Sigma: 'Σ',
  Phi: 'Φ',
  Psi: 'Ψ',
  Omega: 'Ω',
  times: '×',
  div: '÷',
  cdot: '·',
  pm: '±',
  mp: '∓',
  le: '≤',
  leq: '≤',
  ge: '≥',
  geq: '≥',
  ne: '≠',
  neq: '≠',
  approx: '≈',
  equiv: '≡',
  sim: '∼',
  propto: '∝',
  infty: '∞',
  partial: '∂',
  nabla: '∇',
  emptyset: '∅',
  in: '∈',
  notin: '∉',
  subset: '⊂',
  supset: '⊃',
  subseteq: '⊆',
  supseteq: '⊇',
  cup: '∪',
  cap: '∩',
  rightarrow: '→',
  leftarrow: '←',
  Rightarrow: '⇒',
  Leftarrow: '⇐',
  leftrightarrow: '↔',
  Leftrightarrow: '⇔',
  angle: '∠',
  triangle: '△',
  perp: '⊥',
  parallel: '∥',
  circ: '∘',
  degree: '°',
  prime: '′',
  sum: '∑',
  prod: '∏',
  int: '∫',
  oint: '∮',
  forall: '∀',
  exists: '∃',
  neg: '¬',
  land: '∧',
  lor: '∨',
  ldots: '…',
  cdots: '⋯',
  dots: '…',
  langle: '⟨',
  rangle: '⟩',
  lfloor: '⌊',
  rfloor: '⌋',
  lceil: '⌈',
  rceil: '⌉',
};

const OPERATORS = new Set([...'+-=<>()[]|/!,:;']);

/**
 * 按顶层 \\（或 \cr）把环境体分行。嵌套环境、花括号组内的 \\ 不分行，
 * \\[6pt] 的行距参数一并跳过。
 */
function splitEnvironmentRows(body: string): string[] {
  const rows: string[] = [];
  let depth = 0;
  let braceDepth = 0;
  let start = 0;
  let index = 0;
  while (index < body.length) {
    if (body.startsWith('\\begin{', index)) {
      depth += 1;
      index += '\\begin{'.length;
      continue;
    }
    if (body.startsWith('\\end{', index)) {
      depth = Math.max(depth - 1, 0);
      index += '\\end{'.length;
      continue;
    }
    const char = body[index] ?? '';
    if (char === '{') braceDepth += 1;
    if (char === '}') braceDepth = Math.max(braceDepth - 1, 0);
    const isRowBreak =
      depth === 0 &&
      braceDepth === 0 &&
      (body.startsWith('\\\\', index) ||
        /^\\cr(?![a-zA-Z])/.test(body.slice(index)));
    if (isRowBreak) {
      rows.push(body.slice(start, index));
      index += body.startsWith('\\\\', index) ? 2 : 3;
      // 跳过 \\[6pt] 行距
      if (body[index] === '[') {
        const close = body.indexOf(']', index);
        if (close !== -1) index = close + 1;
      }
      start = index;
      continue;
    }
    // \& \{ 等转义字符不参与分行/分列判断
    index += char === '\\' ? 2 : 1;
  }
  rows.push(body.slice(start));
  return rows;
}

/** 按顶层 & 把一行分列，\& 是字面量不分列。 */
function splitEnvironmentCells(row: string): string[] {
  const cells: string[] = [];
  let depth = 0;
  let braceDepth = 0;
  let start = 0;
  let index = 0;
  while (index < row.length) {
    if (row.startsWith('\\begin{', index)) {
      depth += 1;
      index += '\\begin{'.length;
      continue;
    }
    if (row.startsWith('\\end{', index)) {
      depth = Math.max(depth - 1, 0);
      index += '\\end{'.length;
      continue;
    }
    const char = row[index] ?? '';
    if (char === '{') braceDepth += 1;
    if (char === '}') braceDepth = Math.max(braceDepth - 1, 0);
    if (char === '&' && depth === 0 && braceDepth === 0) {
      cells.push(row.slice(start, index));
      index += 1;
      start = index;
      continue;
    }
    index += char === '\\' ? 2 : 1;
  }
  cells.push(row.slice(start));
  return cells;
}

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
    if (char === '&') {
      // 环境内的 & 已在分列时消费；游离的对齐标记不显示
      this.pos += 1;
      return '<mspace width="0.5em"></mspace>';
    }
    if (char === '~') {
      this.pos += 1;
      return '<mspace width="0.25em"></mspace>';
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
      if (char === '\\') {
        // \\ 换行，可带 [6pt] 之类的行距参数；环境内已在分行时消费
        this.skipOptionalBracket();
        return '<mspace linebreak="newline"></mspace>';
      }
      const spacing: Record<string, string> = {
        ' ': '0.25em',
        '!': '-0.166em',
        ',': '0.166em',
        ':': '0.222em',
        ';': '0.278em',
        '>': '0.222em',
      };
      const width = spacing[char];
      if (width) return `<mspace width="${width}"></mspace>`;
      return `<mo>${escapeHtml(char)}</mo>`;
    }
    const start = this.pos;
    while (/[a-zA-Z]/.test(this.peek())) this.pos += 1;
    const command = this.source.slice(start, this.pos);

    switch (command) {
      case 'begin': {
        const environment = this.readBracedRaw().trim();
        return this.parseEnvironment(environment);
      }
      case 'end': {
        // 游离的 \end{...}（无配对 \begin）直接吞掉，不显示环境名
        this.readBracedRaw();
        return '';
      }
      case 'quad': {
        return '<mspace width="1em"></mspace>';
      }
      case 'qquad': {
        return '<mspace width="2em"></mspace>';
      }
      case 'enspace': {
        return '<mspace width="0.5em"></mspace>';
      }
      case 'thinspace': {
        return '<mspace width="0.166em"></mspace>';
      }
      case 'medspace': {
        return '<mspace width="0.222em"></mspace>';
      }
      case 'thickspace': {
        return '<mspace width="0.278em"></mspace>';
      }
      case 'hspace': {
        const width = this.readBracedRaw().trim();
        const safe = /^-?\d+(?:\.\d+)?(?:em|ex|px|pt|mm|cm|in)$/.test(width)
          ? width
          : '1em';
        return `<mspace width="${safe}"></mspace>`;
      }
      case 'cr': {
        return '<mspace linebreak="newline"></mspace>';
      }
      case 'hline': {
        return '';
      }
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

  /** 读取 {..} 原文（不解析），当前字符须为 '{'，否则返回空串。 */
  private readBracedRaw(): string {
    if (this.peek() !== '{') return '';
    this.pos += 1;
    const start = this.pos;
    let depth = 1;
    while (this.pos < this.source.length && depth > 0) {
      const char = this.peek();
      if (char === '\\') {
        this.pos += 2;
        continue;
      }
      if (char === '{') depth += 1;
      if (char === '}') depth -= 1;
      if (depth > 0) this.pos += 1;
    }
    const raw = this.source.slice(start, this.pos);
    if (this.peek() === '}') this.pos += 1;
    return raw;
  }

  /** 跳过 [..] 可选参数（如 \\[6pt]、\begin{aligned}[t]）。 */
  private skipOptionalBracket(): void {
    if (this.peek() !== '[') return;
    let depth = 0;
    while (this.pos < this.source.length) {
      const char = this.peek();
      this.pos += 1;
      if (char === '[') depth += 1;
      if (char === ']') {
        depth -= 1;
        if (depth === 0) break;
      }
    }
  }

  /**
   * 解析 \begin{env}...\end{env}。align/aligned/cases 等多行环境按
   * \\ 分行、& 分列渲染为 MathML mtable；未知环境只渲染其内容。
   */
  private parseEnvironment(environment: string): string {
    // aligned/gathered 可带 [t]/[b]，alignat/alignedat 带 {列数}
    this.skipOptionalBracket();
    if (/^(?:alignedat|alignat)\*?$/.test(environment)) this.readBracedRaw();
    const body = this.readEnvironmentBody();
    const base = environment.replace(/\*$/, '');

    if (base === 'equation' && !body.includes('\\\\')) {
      return `<mrow>${new LatexParser(body).parse()}</mrow>`;
    }
    const tableEnvironments = new Set([
      'align',
      'aligned',
      'alignat',
      'alignedat',
      'cases',
      'dcases',
      'rcases',
      'gather',
      'gathered',
      'equation',
      'split',
    ]);
    if (!tableEnvironments.has(base)) {
      return `<mrow>${new LatexParser(body).parse()}</mrow>`;
    }

    const rows = splitEnvironmentRows(body)
      .map((row) => splitEnvironmentCells(row))
      .filter((cells) => cells.some((cell) => cell.trim() !== ''));
    if (rows.length === 0) return '<mrow></mrow>';
    const columnCount = Math.max(...rows.map((cells) => cells.length));
    const alignPattern =
      base === 'cases' || base === 'dcases' || base === 'rcases'
        ? ['left', 'left']
        : base === 'gather' || base === 'gathered' || base === 'equation'
          ? ['center']
          : ['right', 'left'];
    const columnAlign = Array.from(
      { length: columnCount },
      (_unused, index) => alignPattern[index % alignPattern.length],
    ).join(' ');
    const spacingPattern =
      base === 'cases' || base === 'dcases' || base === 'rcases'
        ? ['1em']
        : alignPattern.length > 1
          ? ['0.3em', '2em']
          : ['0em'];
    const columnSpacing = Array.from(
      { length: Math.max(columnCount - 1, 0) },
      (_unused, index) => spacingPattern[index % spacingPattern.length],
    ).join(' ');
    const tableRows = rows
      .map((cells) => {
        const padded = [
          ...cells,
          ...Array.from({ length: columnCount - cells.length }, () => ''),
        ];
        const tableCells = padded
          .map(
            (cell) =>
              `<mtd>${cell.trim() ? new LatexParser(cell.trim()).parse() : '<mrow></mrow>'}</mtd>`,
          )
          .join('');
        return `<mtr>${tableCells}</mtr>`;
      })
      .join('');
    const table = `<mtable columnalign="${columnAlign}" columnspacing="${columnSpacing}" rowspacing="0.4em">${tableRows}</mtable>`;
    if (base === 'cases' || base === 'dcases') {
      return `<mrow><mo fence="true" stretchy="true">{</mo>${table}</mrow>`;
    }
    if (base === 'rcases') {
      return `<mrow>${table}<mo fence="true" stretchy="true">}</mo></mrow>`;
    }
    return table;
  }

  /** 读取到配对的 \end{...} 为止的原文，嵌套环境按深度配对。 */
  private readEnvironmentBody(): string {
    const start = this.pos;
    let depth = 1;
    let cursor = this.pos;
    while (cursor < this.source.length) {
      const beginAt = this.source.indexOf('\\begin{', cursor);
      const endAt = this.source.indexOf('\\end{', cursor);
      if (endAt === -1) break;
      if (beginAt !== -1 && beginAt < endAt) {
        depth += 1;
        cursor = beginAt + '\\begin{'.length;
        continue;
      }
      depth -= 1;
      if (depth === 0) {
        const body = this.source.slice(start, endAt);
        const closeBrace = this.source.indexOf('}', endAt);
        this.pos = closeBrace === -1 ? this.source.length : closeBrace + 1;
        return body;
      }
      cursor = endAt + '\\end{'.length;
    }
    this.pos = this.source.length;
    return this.source.slice(start);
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
  // 无定界符的裸环境（模型常直接输出 \begin{align*}...\end{align*}）
  text = text.replaceAll(
    /\\begin\{(align\*?|aligned|alignat\*?|alignedat|cases|dcases|rcases|gather\*?|gathered|equation\*?|split)\}([\s\S]*?)\\end\{\1\}/g,
    (match: string) => stash(renderMath(match, true)),
  );
  text = text.replaceAll(/\\\(([\s\S]*?)\\\)/g, (_match, latex: string) =>
    stash(renderMath(latex, false)),
  );
  // $...$ 行内公式：定界符内侧不能是空白，避免把金额 $5 和 $10 误判
  text = text.replaceAll(
    /\$(?!\s)([^$\n]*?)(?<!\s)\$/g,
    (_match, latex: string) => stash(renderMath(latex, false)),
  );

  // 公式外的裸 \quad/\qquad/\\ 按间距/换行处理（代码与公式已抽走）
  text = text
    .replaceAll(/\\qquad(?![a-zA-Z])/g, '\u2003\u2003')
    .replaceAll(/\\quad(?![a-zA-Z])/g, '\u2003')
    .replaceAll(/\\\\(?:\[[^\]]*\])?/g, '\n');

  let html = renderInline(escapeHtml(text)).replaceAll('\n', '<br>');
  blocks.forEach((block, index) => {
    html = html.replace(`\u0000BLOCK${index}\u0000`, block);
  });
  return html;
}

export { renderSafeMarkdown };
