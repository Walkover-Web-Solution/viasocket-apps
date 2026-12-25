/** Keyword ranking of actions, shared by `catalog.searchActions` and the agent tools' search. */

/** What people say → what actions are called. */
const SYNONYMS: Record<string, string> = {
  dm: 'direct message', ping: 'send message', notify: 'send message', post: 'send message', pr: 'pull request', bug: 'issue',
  ticket: 'issue task', todo: 'task', doc: 'document', make: 'create', new: 'create', open: 'create', log: 'create', append: 'add',
  read: 'get list', fetch: 'get', show: 'get list', remove: 'delete', done: 'complete update', finish: 'complete update',
  mark: 'update', change: 'update', edit: 'update', rename: 'update', invite: 'add'
}
const STOP = new Set('a an the to of in on for and or my me our with from is it this that i as by at into all'.split(' '))
const stem = (word: string) => word.replace(/ies$/, 'y').replace(/(ing|ed|es|s)$/, '')
const words = (text: string) =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word && !STOP.has(word))

/** Whether the query is the action's name, give or take the app's: "send message" and "send slack message" are Slack's "Send Message". */
export function isNamed(query: string, action: string, app: string): boolean {
  const asked = new Set(words(query).map(stem))
  const name = new Set(words(action).map(stem))
  const either = new Set([...name, ...words(app).map(stem)])
  return name.size > 0 && [...name].every((word) => asked.has(word)) && [...asked].every((word) => either.has(word))
}

/** Every item with its score, best match first (BM25, a word of the name counting three times); 0 is no word in common. */
export function rankByKeyword<T>(query: string, items: T[], textOf: (item: T) => { name: string; description: string }): Array<{ item: T; score: number }> {
  const docs = items.map((item) => {
    const counts = new Map<string, number>()
    const add = (text: string, weight: number) => {
      for (const word of words(text)) counts.set(stem(word), (counts.get(stem(word)) ?? 0) + weight)
    }
    const { name, description } = textOf(item)
    add(name, 3)
    add(description, 1)
    return { item, counts, length: [...counts.values()].reduce((sum, count) => sum + count, 0) }
  })
  const average = docs.reduce((sum, doc) => sum + doc.length, 0) / (docs.length || 1)
  const weights = new Map<string, number>()
  for (const word of words(query)) {
    weights.set(stem(word), 1)
    for (const other of words(SYNONYMS[word] ?? '')) if (!weights.has(stem(other))) weights.set(stem(other), 0.6)
  }
  const terms = [...weights].map(([term, weight]) => {
    const having = docs.filter((doc) => doc.counts.has(term)).length
    return { term, weight: weight * Math.log(1 + (docs.length - having + 0.5) / (having + 0.5)) }
  })
  const score = (doc: (typeof docs)[number]) =>
    terms.reduce((total, { term, weight }) => {
      const count = doc.counts.get(term) ?? 0
      return total + (weight * count * 2.2) / (count + 1.2 * (0.25 + (0.75 * doc.length) / average))
    }, 0)
  return docs.map((doc) => ({ item: doc.item, score: score(doc) })).sort((a, b) => b.score - a.score)
}
