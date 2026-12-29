import { importLogs, type LogFile } from './importer'

export type FromWorker = { done: number; name: string } | { result: Awaited<ReturnType<typeof importLogs>> }

self.onmessage = async (e: MessageEvent<LogFile[]>) => {
  const say = (m: FromWorker) => self.postMessage(m)
  say({ result: await importLogs(e.data, (done, name) => say({ done, name })) })
}
