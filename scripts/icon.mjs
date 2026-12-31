import { Resvg } from '@resvg/resvg-js'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import pngToIco from 'png-to-ico'

const mark = readFileSync('public/quill.svg', 'utf8')
const badge = mark.replace('viewBox="0 0 64 64">', 'viewBox="-10 -10 84 84"><rect x="-10" y="-10" width="84" height="84" rx="19" fill="#eff9ff"/>')
const sizes = [16, 24, 32, 48, 64, 128, 256]
mkdirSync('build', { recursive: true })
writeFileSync('build/icon.ico', await pngToIco(sizes.map(value =>
  new Resvg(badge, { fitTo: { mode: 'width', value } }).render().asPng())))
