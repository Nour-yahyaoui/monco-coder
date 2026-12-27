/**
 * Rendu Markdown minimal et sûr : tout est échappé avant l'ajout des balises.
 * L'élève ne peut donc jamais injecter de HTML dans la conversation.
 */
export function markdown(input: string): string {
  const escaped = String(input || '').replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string,
  );

  return escaped
    .split('```')
    .map((part, index) => {
      if (index % 2 === 1) {
        const code = part.replace(/^[^\n]*\n/, '').replace(/\n$/, '');
        return `<pre><code>${code}</code></pre>`;
      }
      return part
        .replace(/`([^`\n]+)`/g, '<code>$1</code>')
        .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
        .replace(/^#{1,4} (.+)$/gm, '<strong>$1</strong>')
        .replace(/^\s*[-*] /gm, '• ');
    })
    .join('');
}
