import { createApp } from './app.js'
import { loadEnv } from './config/env.js'
import { startWaitlistScheduler } from './services/waitlistScheduler.js'

const config = loadEnv()
const app = createApp(config)
const stopWaitlist = startWaitlistScheduler(app.locals.db)

app.listen(config.port, () => {
  console.log(`PetLife backend listening on http://127.0.0.1:${config.port}`)
})

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    stopWaitlist()
    process.exit(0)
  })
}
