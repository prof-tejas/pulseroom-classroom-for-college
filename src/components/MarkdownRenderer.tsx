'use client';

import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';

interface MarkdownRendererProps {
  content: string;
  className?: string;
  inline?: boolean;
}

export function MarkdownRenderer({
  content,
  className = '',
  inline = false,
}: MarkdownRendererProps) {
  return (
    <div
      className={`prose-classroom ${inline ? 'inline-block' : 'space-y-3'} text-[var(--text-primary)] leading-relaxed ${className}`}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          h1: ({ children }) => (
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] mt-2 mb-3">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)] mt-3 mb-2">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="text-lg font-semibold text-[var(--text-primary)] mt-2 mb-1.5">
              {children}
            </h3>
          ),
          p: ({ children }) =>
            inline ? (
              <span>{children}</span>
            ) : (
              <p className="text-[var(--text-primary)] leading-relaxed">
                {children}
              </p>
            ),
          ul: ({ children }) => (
            <ul className="list-disc pl-5 space-y-1.5 text-[var(--text-primary)]">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal pl-5 space-y-1.5 text-[var(--text-primary)]">
              {children}
            </ol>
          ),
          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote className="rounded-xl border-l-4 border-[#F59E0B] dark:border-[#FACC15] bg-[var(--surface-muted)] px-4 py-3 text-sm text-[var(--text-primary)]">
              {children}
            </blockquote>
          ),
          table: ({ children }) => (
            <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)] my-3">
              <table className="w-full border-collapse text-sm">{children}</table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-[var(--surface-muted)] text-left font-semibold text-[var(--text-primary)]">
              {children}
            </thead>
          ),
          th: ({ children }) => (
            <th className="border-b border-[var(--border-subtle)] px-3.5 py-2.5 font-semibold">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="border-b border-[var(--border-subtle)] px-3.5 py-2.5 align-top">
              {children}
            </td>
          ),
          code: ({ className: codeClass, children, ...props }) => {
            const isBlock = Boolean(codeClass && codeClass.includes('language-'));
            if (isBlock) {
              return (
                <pre className="overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[#0F172A] dark:bg-black p-3.5 text-xs font-mono text-white">
                  <code className={codeClass} {...props}>
                    {children}
                  </code>
                </pre>
              );
            }
            return (
              <code
                className="rounded-md bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-[0.875em] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                {...props}
              >
                {children}
              </code>
            );
          },
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-amber-700 underline underline-offset-2 hover:text-amber-800 dark:text-[#FACC15] dark:hover:text-amber-300"
            >
              {children}
            </a>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
