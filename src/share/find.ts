/** The code in whatever was pasted: the code itself, a link with it, or a message around it. */
export const findCode = (text: string) => text.match(/pharos\d+\.[\w-]+/)?.[0] ?? null
