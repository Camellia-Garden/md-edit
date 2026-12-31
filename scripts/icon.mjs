import { Resvg } from '@resvg/resvg-js'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import pngToIco, { imagesToIco } from 'png-to-ico'
import { resize } from 'png-to-ico/lib/png.js'
import { PNG } from 'pngjs'

// Windows requests 20 and 40 px icons at 125% scaling, 24 and 48 px at 150%.
const sizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]
const load = name => readFileSync(name, 'utf8')
const page = load('build/markdown.svg')
const smallPage = load('build/markdown-small.svg')

// Preserve the whole scene, including the landscape to the left of the portrait.
// Downsample before masking to keep fine details legible in Explorer and the taskbar.
const art = PNG.sync.read(readFileSync('build/seabreeze.png'))
if (art.width !== art.height) throw new Error('应用图标原画应为正方形')
const base = resize(art, 256, 256)
const icons = sizes.map(size => {
  const image = size === 256 ? base : resize(base, size, size)
  const mask = new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
    <rect width="${size}" height="${size}" rx="${size * .14}"/></svg>`).render().pixels
  for (let i = 3; i < image.data.length; i += 4) image.data[i] = mask[i]
  return image
})
mkdirSync('public', { recursive: true })
writeFileSync('public/seabreeze.png', PNG.sync.write(base))
writeFileSync('build/icon.ico', imagesToIco(icons))

const pages = sizes.map(value => new Resvg(value <= 24 ? smallPage : page,
  { fitTo: { mode: 'width', value } }).render().asPng())
writeFileSync('build/markdown.ico', await pngToIco(pages))
