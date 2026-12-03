// Bun's text imports: `import s from './x.html' with { type: 'text' }`.
declare module '*.html' { const text: string; export default text }
