import { useState, useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Highlight, themes } from 'prism-react-renderer';
import { Check, Copy, Download, Eye, Code2, ExternalLink } from 'lucide-react';
import type { ThemeMode } from '../types';

interface MarkdownRendererProps {
  content: string;
  theme: ThemeMode;
  isStreaming?: boolean;
}

function isSafeHref(href?: string): boolean {
  if (!href) return false;
  try {
    const parsed = new URL(href, 'https://example.com');
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:';
  } catch {
    return false;
  }
}

interface CodeBlockProps {
  language: string;
  code: string;
  theme: ThemeMode;
}

function normalizeLanguage(lang: string): string {
  const lower = lang.toLowerCase().trim();
  const aliases: Record<string, string> = {
    js: 'javascript',
    ts: 'typescript',
    py: 'python',
    sh: 'bash',
    shell: 'bash',
    yml: 'yaml',
    htm: 'markup',
    html: 'markup',
    svg: 'markup',
    xml: 'markup',
  };
  return aliases[lower] || lower || 'text';
}

function CodeBlock({ language, code, theme }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  const rawLang = (language || 'texto').toLowerCase().trim();
  const prismLang = normalizeLanguage(rawLang);
  const trimmedCode = code.replace(/\n$/, '');

  const previewKind = useMemo<'html' | 'svg' | null>(() => {
    if (rawLang === 'svg' || (rawLang === 'xml' && trimmedCode.trim().startsWith('<svg'))) {
      return 'svg';
    }
    if (
      rawLang === 'html' ||
      rawLang === 'htm'
    ) {
      return 'html';
    }
    return null;
  }, [rawLang, trimmedCode]);

  const previewSrcDoc = useMemo(() => {
    if (previewKind === 'svg') {
      return `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:16px;display:flex;align-items:center;justify-content:center;min-height:100vh;box-sizing:border-box;background:${theme === 'dark' ? '#0F131B' : '#FFFFFF'};}svg{max-width:100%;height:auto;}</style></head><body>${trimmedCode}</body></html>`;
    }
    if (previewKind === 'html') {
      return trimmedCode;
    }
    return '';
  }, [previewKind, trimmedCode, theme]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(trimmedCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownload = () => {
    const extMap: Record<string, string> = {
      javascript: 'js',
      typescript: 'ts',
      python: 'py',
      html: 'html',
      css: 'css',
      json: 'json',
      sql: 'sql',
      bash: 'sh',
      svg: 'svg',
      markdown: 'md',
      tsx: 'tsx',
      jsx: 'jsx',
    };
    const ext = extMap[rawLang] || (rawLang === 'texto' ? 'txt' : rawLang);
    const blob = new Blob([trimmedCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `codigo.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="my-4 overflow-hidden rounded-xl border border-[#E4E7EC] bg-[#F8F9FB] dark:border-[#232A38] dark:bg-[#0F131B]">
      <div className="flex items-center justify-between gap-3 border-b border-[#E4E7EC] bg-[#F2F4F7] px-3.5 py-2 dark:border-[#232A38] dark:bg-[#151A24]">
        <span className="font-mono text-xs text-[#475467] dark:text-[#98A2B3] lowercase">
          {rawLang}
        </span>
        <div className="flex items-center gap-1">
          {previewKind && (
            <button
              type="button"
              onClick={() => setShowPreview((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-[#344054] transition-colors hover:bg-[#E4E7EC] dark:text-[#D0D5DD] dark:hover:bg-[#232A38] whitespace-nowrap shrink-0"
            >
              {showPreview ? <Code2 className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              <span>{showPreview ? 'Ver código' : 'Vista previa'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleDownload}
            title="Descargar archivo"
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-[#344054] transition-colors hover:bg-[#E4E7EC] dark:text-[#D0D5DD] dark:hover:bg-[#232A38] whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Descargar</span>
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-[#344054] transition-colors hover:bg-[#E4E7EC] dark:text-[#D0D5DD] dark:hover:bg-[#232A38] whitespace-nowrap shrink-0"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#16A34A] dark:text-[#4ADE80]" />
                <span className="text-[#16A34A] dark:text-[#4ADE80]">Copiado</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copiar</span>
              </>
            )}
          </button>
        </div>
      </div>

      {showPreview && previewKind ? (
        <div className="bg-white dark:bg-[#0B0E14]">
          <iframe
            title="Vista previa de código"
            sandbox={previewKind === 'html' ? 'allow-scripts' : ''}
            srcDoc={previewSrcDoc}
            className="h-[360px] w-full border-0"
          />
        </div>
      ) : (
        <Highlight
          theme={theme === 'dark' ? themes.oneDark : themes.github}
          code={trimmedCode}
          language={prismLang}
        >
          {({ tokens, getLineProps, getTokenProps }) => (
            <pre className="overflow-x-auto p-4 font-mono text-[13px] leading-relaxed">
              <code>
                {tokens.map((line, i) => (
                  <div key={i} {...getLineProps({ line })} className="table-row">
                    <span className="table-cell select-none pr-4 text-right text-[11px] text-[#98A2B3] tabular-nums dark:text-[#475467]">
                      {i + 1}
                    </span>
                    <span className="table-cell">
                      {line.map((token, key) => (
                        <span key={key} {...getTokenProps({ token })} />
                      ))}
                    </span>
                  </div>
                ))}
              </code>
            </pre>
          )}
        </Highlight>
      )}
    </div>
  );
}

export function MarkdownRenderer({ content, theme, isStreaming = false }: MarkdownRendererProps) {
  return (
    <div className="text-[15.5px] leading-[1.72] text-[#1D2939] dark:text-[#EAECF0] break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1 className="font-display mt-6 mb-3 text-2xl font-semibold tracking-tight text-[#101828] dark:text-[#F9FAFB] first:mt-0">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="font-display mt-6 mb-2.5 text-xl font-semibold tracking-tight text-[#101828] dark:text-[#F9FAFB] first:mt-0">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="font-display mt-5 mb-2 text-[17px] font-semibold text-[#101828] dark:text-[#F9FAFB] first:mt-0">
              {children}
            </h3>
          ),
          h4: ({ children }) => (
            <h4 className="mt-4 mb-1.5 text-[15px] font-semibold text-[#101828] dark:text-[#F9FAFB]">
              {children}
            </h4>
          ),
          p: ({ children }) => <p className="mb-3.5 last:mb-0">{children}</p>,
          ul: ({ children }) => (
            <ul className="mb-4 ml-5 list-disc space-y-1.5 marker:text-[#667085] dark:marker:text-[#98A2B3] last:mb-0">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="mb-4 ml-5 list-decimal space-y-1.5 marker:font-mono marker:text-xs marker:text-[#667085] dark:marker:text-[#98A2B3] last:mb-0">
              {children}
            </ol>
          ),
          li: ({ children }) => <li className="pl-1">{children}</li>,
          strong: ({ children }) => (
            <strong className="font-semibold text-[#101828] dark:text-[#FFFFFF]">{children}</strong>
          ),
          em: ({ children }) => <em className="italic">{children}</em>,
          hr: () => <hr className="my-6 border-t border-[#E4E7EC] dark:border-[#232A38]" />,
          blockquote: ({ children }) => (
            <blockquote className="my-4 rounded-xl border border-[#E4E7EC] bg-[#F4F6F8] px-4 py-3 text-[14.5px] italic text-[#344054] dark:border-[#232A38] dark:bg-[#131822] dark:text-[#CBD5E1]">
              {children}
            </blockquote>
          ),
          a: ({ href, children }) => {
            if (!isSafeHref(href)) {
              return <span>{children}</span>;
            }
            return (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-baseline gap-0.5 font-medium text-[#1D4ED8] underline decoration-[#1D4ED8]/35 underline-offset-2 transition-colors hover:text-[#1E40AF] hover:decoration-[#1E40AF] dark:text-[#60A5FA] dark:decoration-[#60A5FA]/40 dark:hover:text-[#93C5FD]"
              >
                <span>{children}</span>
                <ExternalLink className="inline h-3 w-3 shrink-0 self-center opacity-70" />
              </a>
            );
          },
          table: ({ children }) => (
            <div className="my-4 overflow-x-auto rounded-xl border border-[#E4E7EC] dark:border-[#232A38]">
              <table className="w-full border-collapse text-left text-[13.5px] leading-snug tabular-nums">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="border-b border-[#E4E7EC] bg-[#F2F4F7] text-[#344054] dark:border-[#232A38] dark:bg-[#151A24] dark:text-[#D0D5DD]">
              {children}
            </thead>
          ),
          tbody: ({ children }) => (
            <tbody className="divide-y divide-[#EAECF0] bg-white dark:divide-[#1F2633] dark:bg-[#0F131B]">
              {children}
            </tbody>
          ),
          th: ({ children }) => <th className="px-3.5 py-2.5 font-semibold">{children}</th>,
          td: ({ children }) => <td className="px-3.5 py-2.5 align-top">{children}</td>,
          code: ({ className, children, ...props }) => {
            const match = /language-([\w-]+)/.exec(className || '');
            const text = String(children ?? '');
            const isBlock = Boolean(match) || text.includes('\n');
            if (isBlock) {
              return <CodeBlock language={match?.[1] || 'texto'} code={text} theme={theme} />;
            }
            return (
              <code
                {...props}
                className="rounded-md bg-[#EEF1F5] px-1.5 py-0.5 font-mono text-[0.86em] text-[#101828] dark:bg-[#1C2331] dark:text-[#E2E8F0]"
              >
                {children}
              </code>
            );
          },
          pre: ({ children }) => <>{children}</>,
        }}
      >
        {content}
      </ReactMarkdown>
      {isStreaming && content.length > 0 && <span className="streaming-caret" aria-hidden="true" />}
    </div>
  );
}
