const { createHash } = require('node:crypto')
const { readFileSync } = require('node:fs')
const path = require('node:path')

const here = __dirname
const projectRoot = path.resolve(here, '..', '..', '..')
const files = [
  path.join(projectRoot, 'apps', 'shell', 'static', 'hybrid', 'web', 'cloud.js'),
  path.join(projectRoot, 'services', 'api', 'public', 'cloud.js')
]

try {
  const contents = files.map(file => readFileSync(file))
  const hashes = contents.map(content => createHash('sha256').update(content).digest('hex'))
  files.forEach((file, index) => {
    console.log(`${path.relative(projectRoot, file)}\n  SHA-256 ${hashes[index]}`)
  })
  if (!contents[0].equals(contents[1])) {
    console.error('\ncloud.js 双副本不一致：请同步两份文件后重新构建。')
    process.exitCode = 1
  } else {
    console.log('\ncloud.js 双副本字节一致。')
  }
} catch (error) {
  console.error(`cloud.js 一致性校验失败：${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
}
