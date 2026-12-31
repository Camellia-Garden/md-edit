import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { EditorView } from '@codemirror/view'
import { tags as t } from '@lezer/highlight'

const syntax = HighlightStyle.define([
  { tag: t.heading1, fontSize: '1.24em', fontWeight: '700', color: 'var(--ink)' },
  { tag: t.heading2, fontSize: '1.13em', fontWeight: '700', color: 'var(--ink)' },
  { tag: [t.heading3, t.heading4, t.heading5, t.heading6], fontSize: '1.05em', fontWeight: '650' },
  { tag: t.emphasis, fontStyle: 'italic', color: '#794e9f' },
  { tag: t.strong, fontWeight: '700', color: '#a53967' },
  { tag: t.strikethrough, textDecoration: 'line-through', color: 'var(--muted)' },
  { tag: t.quote, color: '#45678b' },
  { tag: t.monospace, color: '#08766e' },
  { tag: [t.meta, t.processingInstruction], color: '#2574b7' },
  { tag: [t.link, t.url], color: '#186db7', textDecoration: 'underline', textUnderlineOffset: '3px' },
  { tag: [t.keyword, t.operatorKeyword, t.bool, t.null, t.modifier], color: '#7b43ac' },
  { tag: [t.variableName, t.propertyName, t.attributeName], color: '#245782' },
  { tag: [t.string, t.special(t.string), t.regexp], color: '#09705b' },
  { tag: [t.number, t.atom, t.className, t.typeName], color: '#ab4364' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.tagName], color: '#1768a6' },
  { tag: [t.labelName, t.contentSeparator], color: '#705ba0' },
  { tag: [t.comment, t.documentMeta], color: 'var(--muted)', fontStyle: 'italic' },
  { tag: t.invalid, textDecoration: 'underline wavy #c94264' },
])

const theme = EditorView.theme({
  '&': { height: '100%', color: 'var(--ink)', background: 'transparent', fontSize: 'inherit' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': {
    fontFamily: '"Cascadia Code", Consolas, "Microsoft YaHei UI", monospace',
    lineHeight: '1.95', overflow: 'auto', fontVariantLigatures: 'none',
  },
  '.cm-content': {
    padding: 'var(--editor-padding-top, 20px) 0 var(--editor-padding-bottom, 20px)',
    caretColor: 'var(--accent)', minHeight: '100%',
  },
  '.cm-line': { padding: '0 16px 0 10px' },
  '.cm-embedded-image': {
    display: 'inline-block', border: '1px solid var(--line)', borderRadius: '5px',
    padding: '0 6px', background: 'var(--code-bg)', color: '#276898', fontSize: '.86em', lineHeight: '1.6',
  },
  '.cm-gutters': { background: 'transparent', color: 'var(--muted)', border: 'none' },
  '.cm-lineNumbers .cm-gutterElement': {
    padding: '0 12px 0 16px', minWidth: '3.75em', fontSize: '.83em',
    display: 'flex', alignItems: 'baseline', justifyContent: 'end',
    lineHeight: '2.35', opacity: '.72',
  },
  '.cm-lineNumbers .cm-activeLineGutter': { color: 'var(--accent)', opacity: '1' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'rgba(91, 161, 225, .095)' },
  '.cm-cursor, .cm-dropCursor': { borderLeft: '2px solid var(--accent)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection, .cm-content::selection': {
    backgroundColor: 'rgba(88, 163, 236, .27)',
  },
  '.cm-selectionMatch': { background: '#80d7ce2e' },
  '.cm-searchMatch': { background: '#ffcd5966', outline: '1px solid #c8832588' },
  '.cm-searchMatch.cm-searchMatch-selected': { background: '#ffb243aa' },
  '.cm-panels': { background: 'var(--panel)', color: 'var(--ink)', borderColor: 'var(--line)' },
  '.cm-panel.cm-search': {
    padding: '10px 28px 10px 14px', fontFamily: 'inherit', fontSize: '13px', lineHeight: '2.3',
  },
  '.cm-panel.cm-search .cm-textfield, .cm-panel.cm-search .cm-button': {
    background: 'var(--code-bg)', border: '1px solid var(--line)', borderRadius: '5px',
    color: 'inherit', font: 'inherit', lineHeight: '1.5', padding: '3px 8px', margin: '2px 5px 2px 0',
  },
  '.cm-panel.cm-search .cm-button': { cursor: 'pointer' },
  '.cm-panel.cm-search .cm-button:hover': { borderColor: 'var(--accent)' },
  '.cm-panel.cm-search input[type=checkbox]': { verticalAlign: 'middle', accentColor: 'var(--accent)' },
  '.cm-panel.cm-search button[name=close]': { color: 'inherit', right: '6px', top: '6px' },
}, { dark: false })

export const editorTheme = [theme, syntaxHighlighting(syntax)]
