import { Resvg } from '@resvg/resvg-js'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import pngToIco from 'png-to-ico'

// Windows requests 20 and 40 px icons at 125% scaling, 24 and 48 px at 150%.
const sizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]
const load = name => readFileSync(name, 'utf8')
const fox = load('public/letter-fox.svg')
const page = load('build/markdown.svg')
const smallPage = load('build/markdown-small.svg')

mkdirSync('build', { recursive: true })
for (const [name, source] of [
  ['icon', () => fox],
  ['markdown', size => size <= 24 ? smallPage : page],
]) {
  const images = sizes.map(value => new Resvg(source(value), { fitTo: { mode: 'width', value } }).render().asPng())
  writeFileSync('build/' + name + '.ico', await pngToIco(images))
}
