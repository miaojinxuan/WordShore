const fs = require('node:fs')
const path = require('node:path')

const source = path.join(__dirname, '..', 'apps', 'shell', 'static', 'hybrid', 'web')
const destination = path.join(__dirname, 'app')

fs.rmSync(destination, { recursive: true, force: true })
fs.cpSync(source, destination, { recursive: true })

console.log(`Copied H5 kernel to ${destination}`)
