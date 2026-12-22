import PQueue from 'p-queue'

export const messageQueue = new PQueue({
  concurrency: 5, 
  timeout: 30000, 
  throwOnTimeout: false
})
export const commandQueue = new PQueue({
  concurrency: 2

})
export const mediaQueue = new PQueue({
  concurrency: 2, 
  timeout: 60000, 
  throwOnTimeout: false
})
