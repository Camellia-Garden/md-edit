import { test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { locate } from '../src/Notes'
import type { Mark } from '../src/library'
import { fold, unfold } from '../src/Section'

const sample: Mark = { id: '1', at: 1, quote: '海风', before: '听', after: '的声音', color: 'sky', note: '', starred: true }

test('批注位置随正文移动，重复引文由上下文区分', () => {
  assert.equal(locate('听海风的声音', sample), 1)
  assert.equal(locate('窗外，听海风的声音', sample), 4)
  const changed = '海风吹过窗台。有人在听海风的声音。'
  assert.equal(locate(changed, sample), changed.lastIndexOf('海风'))
  assert.equal(locate('海风。海风。', sample), -1)
  assert.equal(locate('静谧的天空', sample), -1)
})

test('折叠章节保留内层折叠状态，同级和上级标题继续可见', () => {
  const document = new JSDOM('<div class="markdown-body">' +
    ['h1','p','h2','p','h3','p','h2','p','h1'].map(tag => '<' + tag + '>' +
      (tag === 'p' ? '正文' : '<button class="fold" aria-expanded="true"></button>') + '</' + tag + '>').join('') + '</div>').window.document
  const buttons = document.querySelectorAll('button')
  const visible = () => [...document.querySelectorAll('.markdown-body > :not([hidden])')].map(n => n.tagName).join(' ')
  fold(buttons[2])
  fold(buttons[1])
  assert.equal(visible(), 'H1 P H2 H2 P H1')
  fold(buttons[1])
  assert.equal(visible(), 'H1 P H2 P H3 H2 P H1')
  unfold(document.body)
  assert.equal(visible(), 'H1 P H2 P H3 P H2 P H1')
  assert.equal(buttons[2].getAttribute('aria-expanded'), 'true')
})
