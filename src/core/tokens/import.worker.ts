import { importLogs } from './importer'

export type FromWorker = { done: number; name: string } | { result: Awaited<ReturnType<typeof importLogs>> }

self.onmessage = async (e: MessageEvent<File[]>) => {
  const say = (m: FromWorker) => self.postMessage(m)
  say({ result: await importLogs(e.data, (done, name) => say({ done, name })) })
}
